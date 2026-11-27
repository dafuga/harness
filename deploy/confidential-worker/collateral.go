package main

import (
	"context"
	"crypto/x509"
	"errors"
	"strings"
	"time"

	"github.com/google/go-sev-guest/verify/trust"
)

// The library verifies the CRL signature. Also enforce its validity window on
// the Mac, including when the underlying library fetches without a context.
type collateral struct {
	ctx    context.Context
	source trust.HTTPSGetter
	now    time.Time
}

func (c collateral) Get(url string) ([]byte, error) {
	data, err := trust.GetWith(c.ctx, c.source, url)
	if err != nil {
		return nil, errors.New("AMD collateral unavailable")
	}
	if strings.HasSuffix(url, "/crl") {
		list, err := x509.ParseRevocationList(data)
		if err != nil || c.now.Before(list.ThisUpdate) || !c.now.Before(list.NextUpdate) {
			return nil, errors.New("AMD revocation list is missing or stale")
		}
	}
	return data, nil
}
