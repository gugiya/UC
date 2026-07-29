#!/bin/bash

export PATH=/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin

cd /Users/gugiya/server/UC/artifacts/erp-dashboard

exec /opt/homebrew/bin/pnpm dev --host 0.0.0.0
