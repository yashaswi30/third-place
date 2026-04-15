# Third Places — Deployment Guide

Complete deployment reference for the Third Places full-stack application.
This document captures every command, resource ID, and pitfall encountered
during the initial deployment so future deployments can be executed without
trial and error.

---

## Architecture

```mermaid
graph LR
    Browser["Browser"]

    subgraph AWS["AWS — ap-southeast-4 (Melbourne)"]
        CF["CloudFront<br/>d3igjtzjk4jtjy.cloudfront.net"]
        S3["S3<br/>third-places-frontend-prod"]
        APIGW["API Gateway v2<br/>iudtxtawti"]
        Lambda["Lambda<br/>third-places-api-prod"]
        RDS["RDS PostgreSQL + PostGIS<br/>db-master-instance-5120"]
    end

    Browser -->|"HTTPS"| CF
    CF -->|"OAC"| S3
    Browser -->|"API calls"| APIGW
    APIGW -->|"proxy"| Lambda
    Lambda -->|"psycopg2"| RDS
```

---

## Resource Inventory

| Resource         | Identifier / URL                                                                 |
| ---------------- | -------------------------------------------------------------------------------- |
| AWS Account      | `327425719730` (carl-lee)                                                        |
| Region           | `ap-southeast-4` (Melbourne)                                                     |
| RDS Instance     | `db-master-instance-5120.cnck62mcif5j.ap-southeast-4.rds.amazonaws.com:5432`     |
| RDS Database     | `postgres` (schema: `third_places`)                                              |
| RDS Access       | `PubliclyAccessible: true`, SG `sg-02fe38e901391ec5d` allows `0.0.0.0/0:5432`   |
| Lambda Function  | `third-places-api-prod` (Python 3.11, 512 MB, 30s timeout)                      |
| API Gateway      | `https://iudtxtawti.execute-api.ap-southeast-4.amazonaws.com`                    |
| S3 Bucket        | `third-places-frontend-prod`                                                     |
| CloudFront       | `E2DZNL92WFI2HE` → `https://d3igjtzjk4jtjy.cloudfront.net`                     |
| CloudFront OAC   | `E3I18ONJ603MTG` (`third-places-frontend-oac`)                                   |
| CDK Stack        | `ThirdPlaces-prod`                                                               |
| CDK Bootstrap    | `CDKToolkit` (bootstrapped in `ap-southeast-4`)                                  |

---

## Prerequisites

```bash
# Required tools
aws --version        # aws-cli/2.x
cdk --version        # 2.x
node --version       # 20+ (CDK requirement)
python3 --version    # 3.11+ (matches Lambda runtime)
npm --version        # 10+

# Authenticate (session may expire)
aws login            # or: aws sso login --profile <profile>

# Verify credentials
aws sts get-caller-identity

# Ensure correct region
aws configure get region
# Should return: ap-southeast-4
# If not:
aws configure set region ap-southeast-4
```

---

## Backend Deployment

### First-Time Setup

```bash
cd backend

# Create and activate virtual environment
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt

# Bootstrap CDK in the target region (one-time)
cdk bootstrap aws://327425719730/ap-southeast-4
```

### Deploy / Update

```bash
cd backend
source .venv/bin/activate

# Silence Node version warning (CDK uses jsii which warns on Node 25+)
export JSII_SILENCE_WARNING_UNTESTED_NODE_VERSION=1

# Deploy to production
cdk deploy --context stage=prod --require-approval never
```

The command outputs the API Gateway URL:

```
Outputs:
ThirdPlaces-prod.ApiUrl = https://iudtxtawti.execute-api.ap-southeast-4.amazonaws.com/
```

### Force Lambda Code Update

CDK fingerprints the `runtime/` directory. If only Python files changed but CDK
says "no changes", clear the cache:

```bash
rm -rf cdk.out
cdk deploy --context stage=prod --require-approval never
```

### Verify Backend

```bash
API="https://iudtxtawti.execute-api.ap-southeast-4.amazonaws.com"

# Health check
curl $API/

# Data endpoints
curl "$API/api/popular-places?limit=2"
curl "$API/api/localities"
curl "$API/api/categories"
curl "$API/api/places?page=1&size=5"

# Check Lambda logs (last 5 minutes)
aws logs tail /aws/lambda/third-places-api-prod --since 5m --format short
```

---

## Frontend Deployment

### Build

```bash
cd frontend

# Ensure .env.production has the correct API URL
cat .env.production
# VITE_API_URL=https://iudtxtawti.execute-api.ap-southeast-4.amazonaws.com

# Build for production
npm run build
# Output: dist/
```

### Deploy / Update

```bash
cd frontend

# Upload to S3 (--delete removes stale files)
aws s3 sync dist/ s3://third-places-frontend-prod --delete
```

### Invalidate CloudFront Cache

After updating, invalidate the CDN cache so users see the new version
immediately instead of waiting for TTL expiry:

```bash
aws cloudfront create-invalidation \
  --distribution-id E2DZNL92WFI2HE \
  --paths "/*"
```

### Verify Frontend

Open: https://d3igjtzjk4jtjy.cloudfront.net

---

## Full Redeployment (From Scratch)

If all resources have been deleted and you need to redeploy everything:

### 1. Bootstrap CDK

```bash
cd backend
source .venv/bin/activate
export JSII_SILENCE_WARNING_UNTESTED_NODE_VERSION=1

cdk bootstrap aws://327425719730/ap-southeast-4
```

### 2. Deploy Backend

```bash
cdk deploy --context stage=prod --require-approval never
# Note the API URL from the output
```

### 3. Build and Deploy Frontend

```bash
cd ../frontend

# Set the API URL from step 2
echo 'VITE_API_URL=https://<API_ID>.execute-api.ap-southeast-4.amazonaws.com' > .env.production

npm run build
```

### 4. Create S3 Bucket

```bash
BUCKET="third-places-frontend-prod"
aws s3 mb s3://$BUCKET --region ap-southeast-4
aws s3 sync dist/ s3://$BUCKET --delete
```

### 5. Create CloudFront OAC

```bash
OAC_ID=$(aws cloudfront create-origin-access-control \
  --origin-access-control-config '{
    "Name": "third-places-frontend-oac",
    "Description": "OAC for Third Places frontend S3 bucket",
    "SigningProtocol": "sigv4",
    "SigningBehavior": "always",
    "OriginAccessControlOriginType": "s3"
  }' --query "OriginAccessControl.Id" --output text)

echo "OAC ID: $OAC_ID"
```

### 6. Create CloudFront Distribution

```bash
DIST=$(aws cloudfront create-distribution --distribution-config '{
  "CallerReference": "third-places-'"$(date +%s)"'",
  "Comment": "Third Places Frontend",
  "DefaultRootObject": "index.html",
  "Origins": {
    "Quantity": 1,
    "Items": [{
      "Id": "S3-third-places-frontend-prod",
      "DomainName": "third-places-frontend-prod.s3.ap-southeast-4.amazonaws.com",
      "OriginAccessControlId": "'"$OAC_ID"'",
      "S3OriginConfig": { "OriginAccessIdentity": "" }
    }]
  },
  "DefaultCacheBehavior": {
    "TargetOriginId": "S3-third-places-frontend-prod",
    "ViewerProtocolPolicy": "redirect-to-https",
    "AllowedMethods": {
      "Quantity": 2,
      "Items": ["GET", "HEAD"],
      "CachedMethods": { "Quantity": 2, "Items": ["GET", "HEAD"] }
    },
    "CachePolicyId": "658327ea-f89d-4fab-a63d-7e88639e58f6",
    "Compress": true
  },
  "CustomErrorResponses": {
    "Quantity": 2,
    "Items": [
      { "ErrorCode": 403, "ResponsePagePath": "/index.html", "ResponseCode": "200", "ErrorCachingMinTTL": 10 },
      { "ErrorCode": 404, "ResponsePagePath": "/index.html", "ResponseCode": "200", "ErrorCachingMinTTL": 10 }
    ]
  },
  "Enabled": true
}' --query "Distribution.{Id:Id,Domain:DomainName}" --output json)

echo "$DIST"
# Note the Distribution Id and Domain
```

> **SPA Routing**: The `CustomErrorResponses` section maps 403/404 to `/index.html`
> so client-side routes like `/places` don't return S3 404 errors.

### 7. Attach S3 Bucket Policy

Replace `<DISTRIBUTION_ID>` with the ID from step 6:

```bash
aws s3api put-bucket-policy --bucket third-places-frontend-prod --policy '{
  "Version": "2012-10-17",
  "Statement": [{
    "Sid": "AllowCloudFrontOAC",
    "Effect": "Allow",
    "Principal": { "Service": "cloudfront.amazonaws.com" },
    "Action": "s3:GetObject",
    "Resource": "arn:aws:s3:::third-places-frontend-prod/*",
    "Condition": {
      "StringEquals": {
        "AWS:SourceArn": "arn:aws:cloudfront::327425719730:distribution/<DISTRIBUTION_ID>"
      }
    }
  }]
}'
```

### 8. Wait and Verify

CloudFront takes 5–10 minutes to deploy. Check status:

```bash
aws cloudfront get-distribution --id <DISTRIBUTION_ID> \
  --query "Distribution.Status" --output text
# Wait until: "Deployed"
```

---

## Teardown

To delete all resources:

```bash
# 1. Delete CloudFront distribution (must disable first)
# Use AWS Console: CloudFront → Distribution → Disable → Wait → Delete

# 2. Delete S3 bucket
aws s3 rb s3://third-places-frontend-prod --force

# 3. Delete CDK stack
cd backend
source .venv/bin/activate
export JSII_SILENCE_WARNING_UNTESTED_NODE_VERSION=1
cdk destroy --context stage=prod

# 4. Delete CloudFront OAC
aws cloudfront delete-origin-access-control --id E3I18ONJ603MTG --if-match <ETAG>
```

> **Note**: RDS is managed separately and is NOT part of the CDK stack.
> Do NOT delete the RDS instance unless explicitly intended.

---

## Known Pitfalls

### 1. `psycopg2._psycopg` ImportError on Lambda

**Cause**: Local bundling installed macOS ARM `psycopg2-binary`. Lambda runs
Amazon Linux x86_64.

**Fix**: The `_LocalBundling` class in `backend_stack.py` uses
`--platform manylinux2014_x86_64 --only-binary :all:` to force pip to download
Linux-compatible wheels.

### 2. Docker Not Running

**Cause**: CDK's default bundling strategy uses Docker to run `pip install`
inside a Lambda-compatible container.

**Fix**: The `_LocalBundling` class provides a Docker-free fallback. It runs pip
locally with cross-platform flags. Docker is never required.

### 3. CDK Says "No Changes" After Code Edit

**Cause**: CDK fingerprints the `runtime/` directory. If the hash hasn't
changed (e.g., only whitespace or comments changed), CDK skips the upload.

**Fix**: `rm -rf cdk.out` to clear the build cache, then redeploy.

### 4. `BundlingOptions` AttributeError

**Cause**: In CDK v2.250+, `BundlingOptions` lives in `aws_cdk` (core), not
`aws_cdk.aws_lambda`.

**Fix**: Import from core:
```python
from aws_cdk import BundlingOptions  # ✅ Correct
# NOT: from aws_cdk.aws_lambda import BundlingOptions  # ❌ Removed
```

### 5. Node Version Warning

**Cause**: CDK's jsii runtime prints a wall of `!!` warnings for untested
Node versions (25+).

**Fix**: Silence with environment variable:
```bash
export JSII_SILENCE_WARNING_UNTESTED_NODE_VERSION=1
```

### 6. `erasableSyntaxOnly` TypeScript Build Error

**Cause**: `tsconfig.app.json` has `"erasableSyntaxOnly": true` which forbids
TypeScript-specific syntax like `public readonly` in constructor parameters.

**Fix**: Use standard class field declarations:
```typescript
// ❌ Forbidden
constructor(public readonly status: number) {}

// ✅ Correct
readonly status: number;
constructor(status: number) { this.status = status; }
```

### 7. Ky v2 `prefixUrl` Renamed

**Cause**: Ky v2 renamed `prefixUrl` to `prefix`.

**Fix**: Use `prefix` in `ky.create()`:
```typescript
ky.create({ prefix: "https://..." })  // ✅ v2
```

### 8. AWS CLI Session Expired

**Cause**: IAM Identity Center sessions expire after a configurable period.

**Fix**: Re-authenticate:
```bash
aws login
# or
aws sso login --profile <profile>
```
