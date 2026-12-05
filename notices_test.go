package chakshu

import (
	"strings"
	"testing"
)

func TestEmbeddedLegalNotices(t *testing.T) {
	if !strings.Contains(LicenseText, "MIT License") {
		t.Fatalf("expected LicenseText to contain MIT License, got %q", LicenseText)
	}
	if !strings.Contains(ThirdPartyNoticesText, "modernc.org/sqlite") {
		t.Fatalf("expected ThirdPartyNoticesText to contain modernc.org/sqlite notice")
	}
	if !strings.Contains(ThirdPartyNoticesText, "@dagrejs/dagre") {
		t.Fatalf("expected ThirdPartyNoticesText to contain @dagrejs/dagre notice")
	}
}
