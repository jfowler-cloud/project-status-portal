#!/bin/bash
# build-image.sh — build and push the shared portfolio CodeBuild image to ECR
# Usage: ./build-image.sh
#
# Requires: AWS_PROFILE=cdk-deploy-prod (or credentials for the prod account)
# The ECR repo (psp-build-image) must exist first — deploy the PSP-CodeCommit stack.
set -e

ACCOUNT=$(aws sts get-caller-identity --query Account --output text)
REGION=${AWS_DEFAULT_REGION:-us-east-1}
REPO_URI="${ACCOUNT}.dkr.ecr.${REGION}.amazonaws.com/psp-build-image"

echo "Logging in to ECR..."
aws ecr get-login-password --region "$REGION" | docker login --username AWS --password-stdin "${ACCOUNT}.dkr.ecr.${REGION}.amazonaws.com"

echo "Building custom image..."
docker build -t "$REPO_URI:latest" apps/codebuild/custom-image/

echo "Pushing to ECR..."
docker push "$REPO_URI:latest"

echo "Done. Image: $REPO_URI:latest"
echo ""
echo "To use this image, redeploy the pipelines:"
echo "  cd apps/infra"
echo "  AWS_PROFILE=cdk-deploy-prod npx cdk deploy --all --require-approval never \\"
echo "    --app 'npx ts-node bin/pipeline.ts' -c testDevAccountId=<YOUR_DEV_ACCOUNT_ID>"
