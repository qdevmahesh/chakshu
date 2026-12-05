package network

import (
	"bytes"
	"os/exec"
	"runtime"
	"strconv"
	"strings"
	"time"

	"chakshu/internal/store"
)

// RawSocket represents a parsed OS socket entry prior to agent attribution.
type RawSocket struct {
	PID        int
	Protocol   string
	LocalAddr  string
	RemoteAddr string
	RemotePort int
	State      string
}

// ProcessTraffic holds cumulative per-PID byte counters reported by `nettop`.
type ProcessTraffic struct {
	BytesIn  int64
	BytesOut int64
}

// CollectOnce gathers active OS sockets and per-process byte counters, filters them
// strictly to attributed AI agent/child/MCP PIDs, computes deltas against prevCounters,
// and classifies destination providers.
func CollectOnce(prevCounters map[int]ProcessTraffic) ([]store.NetworkConnectionRecord, map[int]ProcessTraffic, error) {
	attributed, err := DiscoverAttributedProcesses()
	if err != nil {
		return nil, prevCounters, err
	}
	if len(attributed) == 0 {
		return nil, make(map[int]ProcessTraffic), nil
	}

	var sockets []RawSocket
	traffic := make(map[int]ProcessTraffic)

	switch runtime.GOOS {
	case "darwin":
		if out, err := exec.Command("lsof", "-i", "-n", "-P", "-F", "pcnPT").Output(); err == nil {
			sockets = ParseLsofOutput(string(out))
		}
		if out, err := exec.Command("nettop", "-P", "-L", "1", "-J", "bytes_in,bytes_out").Output(); err == nil {
			traffic = ParseNettopOutput(string(out))
		}
	case "linux":
		if out, err := exec.Command("ss", "-tunap").Output(); err == nil {
			sockets = ParseSSOutput(string(out))
		}
	default:
		if out, err := exec.Command("lsof", "-i", "-n", "-P", "-F", "pcnPT").Output(); err == nil {
			sockets = ParseLsofOutput(string(out))
		}
	}

	now := time.Now().UTC()
	var records []store.NetworkConnectionRecord
	deltaAttributed := make(map[int]bool)

	for _, sock := range sockets {
		ap, ok := attributed[sock.PID]
		if !ok {
			continue // Strictly drop non-agent OS traffic
		}
		if sock.RemoteAddr == "" || sock.RemoteAddr == "*" || sock.RemotePort == 0 {
			continue // Skip unbound/listening sockets without a remote peer
		}

		host := ResolveHostCached(sock.RemoteAddr)
		provider := ClassifyEndpoint(sock.RemoteAddr, sock.RemotePort, host)

		t := traffic[sock.PID]
		var deltaSent, deltaRecv int64
		if !deltaAttributed[sock.PID] {
			deltaAttributed[sock.PID] = true
			if prev, hadPrev := prevCounters[sock.PID]; hadPrev {
				if t.BytesOut >= prev.BytesOut {
					deltaSent = t.BytesOut - prev.BytesOut
				}
				if t.BytesIn >= prev.BytesIn {
					deltaRecv = t.BytesIn - prev.BytesIn
				}
			}
		}

		records = append(records, store.NetworkConnectionRecord{
			PID:          sock.PID,
			Agent:        ap.Agent,
			ProcessName:  ap.ProcessName,
			Protocol:     sock.Protocol,
			RemoteAddr:   sock.RemoteAddr,
			RemotePort:   sock.RemotePort,
			ResolvedHost: host,
			Provider:     provider,
			State:        sock.State,
			BytesSent:    t.BytesOut,
			BytesRecv:    t.BytesIn,
			DeltaSent:    deltaSent,
			DeltaRecv:    deltaRecv,
			ObservedAt:   now,
		})
	}

	return records, traffic, nil
}

// ParseLsofOutput parses `lsof -i -n -P -F pcnPT` machine-readable output.
func ParseLsofOutput(output string) []RawSocket {
	var sockets []RawSocket
	var curPID int
	var curProto, curName, curState string

	flush := func() {
		if curPID > 0 && curName != "" {
			localAddr, remoteAddr, remotePort := splitLsofEndpoint(curName)
			if remoteAddr != "" && remotePort > 0 {
				proto := curProto
				if proto == "" {
					proto = "TCP"
				}
				sockets = append(sockets, RawSocket{
					PID:        curPID,
					Protocol:   proto,
					LocalAddr:  localAddr,
					RemoteAddr: remoteAddr,
					RemotePort: remotePort,
					State:      curState,
				})
			}
		}
		curProto = ""
		curName = ""
		curState = ""
	}

	for _, line := range strings.Split(output, "\n") {
		line = strings.TrimRight(line, "\r")
		if line == "" {
			continue
		}
		tag := line[0]
		val := line[1:]
		switch tag {
		case 'p':
			flush()
			curPID, _ = strconv.Atoi(val)
		case 'f':
			flush()
		case 'P':
			curProto = strings.ToUpper(val)
		case 'n':
			curName = val
		case 'T':
			if strings.HasPrefix(val, "ST=") {
				curState = strings.TrimPrefix(val, "ST=")
			}
		}
	}
	flush()
	return sockets
}

func splitLsofEndpoint(name string) (localAddr, remoteAddr string, remotePort int) {
	parts := strings.Split(name, "->")
	if len(parts) != 2 {
		return name, "", 0
	}
	localAddr = parts[0]
	remotePart := parts[1]
	idx := strings.LastIndex(remotePart, ":")
	if idx <= 0 {
		return localAddr, "", 0
	}
	remoteAddr = strings.Trim(remotePart[:idx], "[]")
	remotePort, _ = strconv.Atoi(remotePart[idx+1:])
	return localAddr, remoteAddr, remotePort
}

// ParseNettopOutput parses `nettop -P -L 1 -J bytes_in,bytes_out` CSV output.
// Typical line: `claude.12345,1048576,524288`
func ParseNettopOutput(output string) map[int]ProcessTraffic {
	res := make(map[int]ProcessTraffic)
	for _, raw := range strings.Split(output, "\n") {
		line := strings.TrimSpace(raw)
		if line == "" || strings.HasPrefix(line, "time") || strings.Contains(line, "bytes_in") {
			continue
		}
		fields := strings.Split(line, ",")
		if len(fields) < 3 {
			continue
		}
		procField := strings.TrimSpace(fields[0])
		dotIdx := strings.LastIndex(procField, ".")
		if dotIdx <= 0 || dotIdx == len(procField)-1 {
			continue
		}
		pid, err := strconv.Atoi(procField[dotIdx+1:])
		if err != nil || pid <= 0 {
			continue
		}
		bytesIn, _ := strconv.ParseInt(strings.TrimSpace(fields[1]), 10, 64)
		bytesOut, _ := strconv.ParseInt(strings.TrimSpace(fields[2]), 10, 64)
		res[pid] = ProcessTraffic{
			BytesIn:  bytesIn,
			BytesOut: bytesOut,
		}
	}
	return res
}

// ParseSSOutput parses Linux `ss -tunap` output into RawSocket records.
func ParseSSOutput(output string) []RawSocket {
	var sockets []RawSocket
	for _, raw := range strings.Split(output, "\n") {
		line := strings.TrimSpace(raw)
		if line == "" || strings.HasPrefix(line, "Netid") {
			continue
		}
		fields := strings.Fields(line)
		if len(fields) < 6 {
			continue
		}
		proto := strings.ToUpper(fields[0])
		state := fields[1]
		localAddr := fields[4]
		peer := fields[5]

		idx := strings.LastIndex(peer, ":")
		if idx <= 0 {
			continue
		}
		remoteAddr := strings.Trim(peer[:idx], "[]")
		remotePort, err := strconv.Atoi(peer[idx+1:])
		if err != nil || remotePort <= 0 {
			continue
		}

		// Extract pid=NNN from users:(("proc",pid=1234,fd=5))
		var pid int
		for _, f := range fields[6:] {
			if pIdx := strings.Index(f, "pid="); pIdx >= 0 {
				rest := f[pIdx+4:]
				end := strings.IndexAny(rest, ",)")
				if end > 0 {
					rest = rest[:end]
				}
				pid, _ = strconv.Atoi(rest)
				break
			}
		}
		if pid <= 0 {
			continue
		}

		sockets = append(sockets, RawSocket{
			PID:        pid,
			Protocol:   proto,
			LocalAddr:  localAddr,
			RemoteAddr: remoteAddr,
			RemotePort: remotePort,
			State:      state,
		})
	}
	return sockets
}

var _ = bytes.Buffer{}
