package chakshu

import _ "embed"

// LicenseText is the embedded project LICENSE text.
//
//go:embed LICENSE
var LicenseText string

// ThirdPartyNoticesText is the embedded THIRD_PARTY_NOTICES.md text.
//
//go:embed THIRD_PARTY_NOTICES.md
var ThirdPartyNoticesText string
