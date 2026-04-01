#!/usr/bin/env bash
set -e
npx cdk deploy --all --require-approval never --ci
echo "DEPLOY_EXIT:$?"
