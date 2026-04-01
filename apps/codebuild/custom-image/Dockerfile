# PSP Portfolio Build Image
# Shared CodeBuild image for all portfolio projects (PSP, Idea Fairy, Scaffold, Planner)
# Pre-installs common toolchain to eliminate redundant installs across builds.
#
# Build & push:
#   docker build -t psp-build-image apps/codebuild/custom-image/
#   aws ecr get-login-password | docker login --username AWS --password-stdin <ACCOUNT>.dkr.ecr.us-east-1.amazonaws.com
#   docker tag psp-build-image:latest <ACCOUNT>.dkr.ecr.us-east-1.amazonaws.com/psp-build-image:latest
#   docker push <ACCOUNT>.dkr.ecr.us-east-1.amazonaws.com/psp-build-image:latest
#
# Or use the CDK-managed build: deploy the ImageStack which triggers CodeBuild to build+push.

FROM public.ecr.aws/codebuild/amazonlinux-x86_64-standard:5.0

# ── Node.js 22 (LTS) ─────────────────────────────────────────────────────────
RUN n 22 && npm install -g pnpm@latest --quiet

# ── Python toolchain ──────────────────────────────────────────────────────────
RUN pip install --upgrade pip && \
    pip install uv git-remote-codecommit --quiet

# ── CDK CLI ───────────────────────────────────────────────────────────────────
RUN npm install -g aws-cdk --quiet

# ── Playwright browsers (Chromium only, for E2E tests) ────────────────────────
RUN npx playwright install chromium --with-deps --quiet 2>/dev/null || true

# ── Verify installations ─────────────────────────────────────────────────────
RUN echo "=== Portfolio Build Image ===" && \
    node --version && \
    npm --version && \
    pnpm --version && \
    python3 --version && \
    uv --version && \
    cdk --version && \
    aws --version && \
    git --version
