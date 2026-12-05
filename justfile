set shell := ["bash", "-euo", "pipefail", "-c"]

default:
  @just --list

install:
  npm ci

verify:
  npm run lint
  npm run check
  npm test
  npm run build

a11y:
  npm run build
  npm run test:e2e

# Production deploys come from CI (the deploy-vercel job, see README); this only builds what it would publish.
vercel-build:
  npm run verify
  npm run vercel-build
