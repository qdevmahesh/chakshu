package chakshu

import (
	"strings"
	"testing"
)

func TestEmbeddedLegalNotices(t *testing.T) {
	if !strings.Contains(LicenseText, "MIT License") {
		t.Fatalf("expected LicenseText to contain MIT License, got %q", LicenseText)
	}
	if !strings.Contains(ThirdPartyNoticesText, "Eclipse Public License") {
		t.Fatalf("expected ThirdPartyNoticesText to contain Eclipse Public License notice")
	}
}
