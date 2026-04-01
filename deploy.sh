#!/bin/bash
# deploy.sh — deploy project-status-portal to AWS
# Usage: ./deploy.sh [testing|optimized|premium]
#
# Frontend: S3 + CloudFront (apps/infra — CDK)
# Backend:  Step Functions + Lambda (apps/infra — CDK)

set -e

TIER=${1:-testing}

case $TIER in
  testing|optimized|premium)
    echo "🚀 Deploying project-status-portal to $TIER..."
    ;;
  *)
    echo "Usage: ./deploy.sh [testing|optimized|premium]"
    exit 1
    ;;
esac

# Deploy CDK stacks
cd apps/infra
npx cdk deploy --all --require-approval never -c deploymentTier=$TIER
cd ../..

# Build and deploy frontend
./deploy-frontend.sh
