# Deployment Guide - Auditik Website

Complete guide for deploying the Auditik website to AWS using GitHub Actions, S3, and CloudFront.

## 📋 Prerequisites

Before you can deploy, you need:

1. **AWS Account** with permissions to:

   - Create/manage S3 buckets
   - Create/manage CloudFront distributions
   - Use Route53 for DNS
   - Access CloudWatch for monitoring

2. **GitHub Account** with repository access

3. **Domain**: auditik.com.br (already owned)

## 🔧 AWS Infrastructure Setup

### Step 1: Create S3 Bucket

```bash
# Create S3 bucket for static website
aws s3api create-bucket \
  --bucket auditik-website-prod \
  --region us-east-1

# Block public access (CloudFront will access via OAI)
aws s3api put-public-access-block \
  --bucket auditik-website-prod \
  --public-access-block-configuration \
  "BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true"

# Set bucket policy to allow CloudFront only
# (See CloudFront section below)
```

### Step 2: Create CloudFront Distribution

1. Go to AWS CloudFront Console
2. Click "Create distribution"
3. Configure:

   - **Origin domain**: `auditik-website-prod.s3.us-east-1.amazonaws.com`
   - **Origin access identity**: Create new (OAI)
   - **Viewer protocol policy**: Redirect HTTP to HTTPS
   - **Allowed HTTP methods**: GET, HEAD, OPTIONS
   - **Cache policy**:
     - HTML: 24 hours (86400 seconds)
     - Static assets (.js, .css, .woff): 365 days (31536000 seconds)
     - Images: 365 days
   - **Compress objects**: Yes (gzip + brotli)
   - **HTTP/2**: Enabled
   - **TLS 1.2+**: Yes

4. **Add Custom Domain**:

   - Alternative domain name: `auditik.com.br`
   - SSL certificate: Use AWS Certificate Manager (or request new)
   - Minimum SSL/TLS version: TLSv1.2_2021

5. **Copy Distribution ID** (you'll need this for GitHub Actions)

### Step 2b: Fix refresh (F5) on subpages — `AccessDenied` XML from S3

This project uses `output: "export"` and `trailingSlash: true` in `next.config.js`, so each route is published as a **folder** with `index.html` inside it (for example `out/contato/index.html`). The live URL is `/contato/`.

If CloudFront uses the **S3 REST API** origin (`your-bucket.s3.region.amazonaws.com`) with OAI/OAC, a request to `/contato/` asks S3 for an object whose key is literally `contato/`. That object does not exist (the real key is `contato/index.html`), so S3 responds with **403** and an XML body whose `<Code>` is `AccessDenied`. The home page works because the distribution’s **Default root object** maps `/` to `index.html` only at the site root — not for subfolders.

### Step 2c: HSTS response headers (no preload)

Static export cannot set HTTP headers from Next.js. CI runs [`scripts/ensure-cloudfront-hsts.sh`](scripts/ensure-cloudfront-hsts.sh) on every deploy. That script creates or updates the custom response headers policy in [`infra/cloudfront-response-headers-hsts.json`](infra/cloudfront-response-headers-hsts.json) (`Strict-Transport-Security: max-age=31536000; includeSubDomains`, without `preload`) and attaches it to the default cache behavior when the distribution lacks matching HSTS. If a policy with the same HSTS settings is already attached, the script leaves it alone.

Manual run:

```bash
CLOUDFRONT_DISTRIBUTION_ID=<id> ./scripts/ensure-cloudfront-hsts.sh
```

**Fix (recommended):** attach a **CloudFront Function** on **Viewer request** that rewrites directory URLs to `.../index.html`. Source of truth for the snippet: [`infra/cloudfront-viewer-request-index-html.js`](infra/cloudfront-viewer-request-index-html.js).

1. In AWS Console → **CloudFront** → **Functions** → **Create function**.
2. Name it (for example `auditik-append-index-html`), paste the code from `infra/cloudfront-viewer-request-index-html.js`.
3. Click **Save changes**, then **Publish** (must be published to use in a distribution). This is only needed for the first setup — afterwards CI updates and publishes the function on every deploy (see below).
4. Open your **distribution** → **Behaviors** → select the behavior that serves your site (usually `Default (*)`).
5. **Edit** → **Function associations** → **Viewer request** → choose **CloudFront function** → select the function you published → **Save changes**.
6. Wait for the distribution to deploy, then hard-refresh a subpage (for example `https://auditik.com.br/contato/`).

**SEO (host, HTTP and legacy URLs):** the function 301s known legacy paths (`LEGACY_REDIRECTS`), old WordPress archives (`/tag/`, `/category/`, `/author/` → `/blog/`) and `www` → `https://auditik.com.br`, always preserving the querystring (UTM / `fbclid`). Legacy rules run before the host check, so `www` plus a legacy path is a single 301. Plain HTTP on the apex is a CloudFront 301, not a function response: viewer-request does not receive `cloudfront-forwarded-proto`, so the function cannot tell HTTP from HTTPS on `auditik.com.br`. Behaviors that associate this function use **Viewer protocol policy** **Redirect HTTP to HTTPS**. CI applies that with [`scripts/ensure-cloudfront-viewer-protocol.sh`](scripts/ensure-cloudfront-viewer-protocol.sh) after publishing the function. `http://auditik.com.br/` is one hop to `https://auditik.com.br/`. `http://www.auditik.com.br/` is two hops (`https://www`, then the function to the apex).

**The function is deployed by CI.** The `deploy` job in [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) runs **Sync CloudFront Function**: `update-function` (DEVELOPMENT) → `test-function` (www event must return a 301) → `publish-function` (LIVE). The `build` job runs `npm run test:cf-function` first ([`scripts/test-cloudfront-function.mjs`](scripts/test-cloudfront-function.mjs)). Do not edit the function in the console — the next deploy overwrites it. The function name defaults to `auditik-append-index-html` (override with the `CLOUDFRONT_FUNCTION_NAME` variable); the CI IAM user needs `cloudfront:DescribeFunction`, `UpdateFunction`, `TestFunction` and `PublishFunction`.

Saving in the console is not enough: a function change only takes effect after **Publish** (stage `LIVE`). Check with:

```bash
aws cloudfront describe-function --name auditik-append-index-html --stage LIVE \
  --query 'FunctionSummary.FunctionMetadata.LastModifiedTime'
```

**404 for missing pages:** the OAC cannot `s3:ListBucket`, so S3 answers **403** for any missing key. The distribution has **Custom error responses** 403 → `/404.html` with response code **404** (and 404 → `/404.html`, 404), error caching TTL 60 s. Without them, unknown URLs show the S3 XML `AccessDenied` page.

**Verify after deploy:**

```bash
# Expect a single 301 whose Location is the https apex (not https://www...).
curl -sI https://www.auditik.com.br/contato/ | grep -iE '^(HTTP|location)'
curl -sI http://auditik.com.br/ | grep -iE '^(HTTP|location)'
# http://www is two hops: CloudFront to https://www, then the function to the apex.
curl -sI http://www.auditik.com.br/ | grep -iE '^(HTTP|location)'
curl -sI https://www.auditik.com.br/philips | grep -iE '^(HTTP|location)'
curl -sI https://auditik.com.br/aparelhos-auditivos/ | grep -iE '^(HTTP|location)'
curl -sI https://auditik.com.br/tag/qualquer/ | grep -iE '^(HTTP|location)'
# Expect 404
curl -sI https://auditik.com.br/pagina-que-nao-existe/ | grep -i '^HTTP'
# Expect 200
curl -sI https://auditik.com.br/ https://auditik.com.br/sitemap.xml | grep -i '^HTTP'
```

**Alternative (infrastructure change):** point CloudFront at the bucket’s **S3 website endpoint** (`your-bucket.s3-website-region.amazonaws.com`) with static website hosting enabled and index document `index.html`. That endpoint resolves `folder/` to `folder/index.html` automatically, but the bucket policy and origin setup differ from the REST + OAI pattern above — prefer the function if you already use OAI/OAC.

### Step 3: Configure Route53 DNS

1. Go to Route53 Console
2. Select Hosted Zone for `auditik.com.br`
3. Create A record:
   - Name: `auditik.com.br`
   - Type: A (IPv4 address)
   - Alias: Yes
   - Alias target: Your CloudFront distribution
   - Routing policy: Simple
   - Evaluate target health: No

Wait ~15 minutes for DNS propagation.

### Step 4: Update S3 Bucket Policy

Allow CloudFront OAI to read S3:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "CloudFrontAccess",
      "Effect": "Allow",
      "Principal": {
        "AWS": "arn:aws:iam::cloudfront:user/CloudFront Origin Access Identity [YOUR_OAI]"
      },
      "Action": "s3:GetObject",
      "Resource": "arn:aws:s3:::auditik-website-prod/*"
    }
  ]
}
```

Replace `[YOUR_OAI]` with your CloudFront OAI ID.

## 🔐 GitHub Actions Environment Variables

Configure these in **Settings → Secrets and variables → Actions**, based on how they are used in `.github/workflows/deploy.yml`.

### Required **Secrets**

| Name                       | Purpose                 | Example           |
| -------------------------- | ----------------------- | ----------------- |
| AWS_ACCESS_KEY_ID          | AWS IAM access key      | AKIA2XXXXXXXXXXXX |
| AWS_SECRET_ACCESS_KEY      | AWS IAM secret key      | wJal0SECRET...    |
| NEXT_PUBLIC_TINA_CLIENT_ID | TinaCMS client ID       | abcdefghijklmnop  |
| TINA_TOKEN                 | TinaCMS read/write token| tina_XXXXXXXXXXXX |
| INDEXNOW_KEY               | IndexNow ownership key (8–128 chars: `a-zA-Z0-9-`) | `openssl rand -hex 16` |

### Required **Variables**

| Name                                    | Purpose                       | Example                        |
| --------------------------------------- | ----------------------------- | ------------------------------ |
| AWS_REGION                              | AWS region                    | us-east-1                      |
| AWS_S3_BUCKET                           | S3 bucket name                | auditik-website-prod           |
| CLOUDFRONT_DISTRIBUTION_ID              | CloudFront distribution ID    | E1XXXXXXXXXXXXX                |
| NEXT_PUBLIC_GTM_ID                      | GTM container (GA4 + Google Ads) | GTM-KHQP88V                    |
| NEXT_PUBLIC_GTM_ID_META                 | Cutover sentinel (`empty` / `none` / `off` / `-`) | `empty` |
| NEXT_PUBLIC_META_LEAD_BROWSER_FBQ       | `false` = Meta `LeadFormSubmit` via GTM on `/obrigado/` | false |
| NEXT_PUBLIC_META_PIXEL_ID               | Optional Pixel ID for trackSingle | 856128025882243 (optional) |
| NEXT_PUBLIC_LEAD_PROXY_URL              | Ops reference / legacy; CRM is called by sheet ingest Lambda | https://api.example.com/integrations/leads |
| NEXT_PUBLIC_LEAD_INTEGRATION_NAME       | Lead integration identifier (sent to ingest) | planilha-funil                 |
| NEXT_PUBLIC_AUDITIK_CONVERSION_INGEST_URL | Sheet outbox ingest (required) | https://….amazonaws.com/prod/auditik/conversions/ingest |
| NEXT_PUBLIC_AUDITIK_INGEST_TOKEN        | Ingest auth header (secret)   | (random)                       |
| NEXT_PUBLIC_BENEFIT_ACTIVATE_URL        | Convênios benefit activation  | https://api.example.com/activate |
| NEXT_PUBLIC_GOOGLE_APPOINTMENT_EMBED_SRC | Optional LP Piracicaba iframe src | (see `.env.example`) |
| NEXT_PUBLIC_GOOGLE_APPOINTMENT_FALLBACK_URL | Optional booking link     | https://calendar.app.google/... |
| NEXT_PUBLIC_ATTRIBUTION_BEACON_URL      | Apps Script Web App `/exec`   | https://script.google.com/macros/s/.../exec |
| NEXT_PUBLIC_ATTRIBUTION_BEACON_TOKEN    | Shared with Apps Script secret | (random string) |

The activate endpoint (`gl_activate_benefit` in backend-core) accepts optional `proofImageBase64` + `proofImageMimeType` from the site voucher and attaches the PNG to the internal SES e-mail when valid.

### How to Add (Secrets and Variables)

1. Go to your repository on GitHub
2. Settings → Secrets and variables → Actions
3. For sensitive values, open the **Secrets** tab and click "New repository secret"
4. For non-sensitive config, open the **Variables** tab and click "New repository variable"
5. Add each name/value pair exactly as listed above

The deploy workflow (`.github/workflows/deploy.yml`) runs a **validation step before the build**: required values must be present, `NEXT_PUBLIC_GTM_ID` must look like `GTM-…`, `NEXT_PUBLIC_GTM_ID_META` may be a cutover sentinel (`empty`, `none`, `off`, `-`) or a `GTM-…` id, and lead/benefit URLs must use `https://`. Meta Pixel is initialized by GTM-KHQP88V; production sets `NEXT_PUBLIC_META_LEAD_BROWSER_FBQ=false`.

## 🚀 Deployment Process

### Automatic Deployment (Recommended)

Every push to `main` branch triggers automatic deployment:

```bash
# Make changes locally
git add .
git commit -m "Update website content"
git push origin main

# GitHub Actions automatically:
# 1. Checks out code
# 2. Installs npm dependencies
# 3. Builds Next.js project
# 4. Exports static files to ./out/
# 5. Syncs /out/ to S3
# 6. Invalidates CloudFront cache
# 7. Updates live site
```

**Deployment time**: ~3-5 minutes

### Manual Deployment

If needed to deploy without committing:

```bash
# Set AWS credentials
export AWS_ACCESS_KEY_ID="your_key"
export AWS_SECRET_ACCESS_KEY="your_secret"
export AWS_REGION="us-east-1"

# Build the site
npm run build
npm run export

# Deploy to S3
aws s3 sync ./out s3://auditik-website-prod --delete

# Invalidate CloudFront
aws cloudfront create-invalidation \
  --distribution-id YOUR_DISTRIBUTION_ID \
  --paths "/*"
```

## 📊 Monitoring Deployment

### GitHub Actions

1. Go to repository → Actions tab
2. Select "Deploy to AWS S3 + CloudFront" workflow
3. Monitor the current/latest run:
   - Green ✅ = Success
   - Red ❌ = Failed

### S3 Console

Verify files uploaded:

1. AWS Console → S3
2. Select `auditik-website-prod` bucket
3. Look for `index.html`, `_next/`, etc.
4. Check "Objects" → "Last modified" timestamp

### CloudFront

Check cache status:

1. AWS Console → CloudFront
2. Select distribution
3. Check "Last modified" and "Status" (Deployed = live)

## 🔄 Rollback Procedures

### Quick Rollback to Previous Version

If something breaks after deployment:

```bash
# Version 1: Revert to previous commit
git revert HEAD
git push origin main
# GitHub Actions will auto-redeploy previous version

# Version 2: Redeploy previous S3 version
aws s3 sync s3://auditik-website-prod ./out \
  --sse AES256 \
  --storage-class STANDARD_IA \
  --restore "Days=1"
```

### S3 Version Recovery

Since versioning is enabled:

1. AWS Console → S3 → `auditik-website-prod`
2. Click "Show" next to "Versions"
3. Select file and restore previous version
4. Invalidate CloudFront (`/*`)

## 🧪 Pre-Deployment Testing

Before pushing to `main`, test locally:

```bash
# Build locally
npm run build

# Test exported site
npm run export

# Serve locally to test
npx http-server ./out

# Visit http://localhost:8080 and check:
# - [ ] All pages load
# - [ ] Links work
# - [ ] Images display
# - [ ] Responsive on mobile (DevTools)
# - [ ] No console errors (F12)
```

## 📈 Performance Optimization

### Cache Headers

The deployment automatically sets:

- **HTML files** (index.html, etc.):

  - Cache-Control: public, max-age=3600 (1 hour)
  - Reason: Frequent updates

- **Static assets** (.js, .css, .woff, .ttf):

  - Cache-Control: public, max-age=31536000, immutable (1 year)
  - Reason: Hashed filenames change with every build

- **Images**:
  - Cache-Control: public, max-age=31536000 (1 year)
  - Reason: Optimized by Next.js

### Monitoring Performance

Check site speed:

1. [PageSpeed Insights](https://pagespeed.web.dev/) → Enter auditik.com.br
2. [WebPageTest](https://www.webpagetest.org/) → Detailed analysis
3. CloudWatch → Monitor CDN metrics

Target scores:

- ✅ Performance: 90+
- ✅ Accessibility: 90+
- ✅ Best Practices: 90+
- ✅ SEO: 95+

## 🔍 SEO & Indexing

### Google Search Console

1. Sign in to [Google Search Console](https://search.google.com/search-console)
2. Add property: `auditik.com.br`
3. Verify domain (DNS method recommended)
4. Submit sitemap: `https://auditik.com.br/sitemap.xml`
5. Check for crawl errors

### Bing Webmaster Tools

1. Sign in to [Bing Webmaster Tools](https://www.bing.com/webmasters)
2. Add site: `auditik.com.br`
3. Submit sitemap

### IndexNow (automatic after deploy)

After a successful S3 sync and CloudFront invalidation, GitHub Actions:

1. Writes `/{INDEXNOW_KEY}.txt` into the deploy artifact (key content = the secret value)
2. Syncs that file to S3 with short cache (same as other `.txt` files)
3. POSTs all URLs from `out/sitemap.xml` to `https://api.indexnow.org/indexnow` (one request per host: apex and `www` if both appear)

**Setup**

1. Generate a key: `openssl rand -hex 16`
2. Add repository/environment secret `INDEXNOW_KEY` (environment `prod`) with that value
3. Redeploy once so `https://auditik.com.br/{your-key}.txt` returns the key as plain text

**Local test** (after a build that produced `out/sitemap.xml`, and with the key file already live in production):

```bash
INDEXNOW_KEY=your-key SITEMAP_PATH=./out/sitemap.xml npm run indexnow
```

The IndexNow workflow step uses `continue-on-error: true` so a ping failure does not fail the deploy. Google is not notified via IndexNow; keep the Search Console sitemap submission above.

## 🆘 Troubleshooting

### Issue: Deployment fails in GitHub Actions

**Check**:

1. GitHub Secrets are set correctly (❌ typos common)
2. AWS credentials are valid (not expired)
3. S3 bucket exists
4. CloudFront distribution ID is correct

**Fix**:

```bash
# Test AWS credentials locally
aws s3 ls s3://auditik-website-prod --region us-east-1

# If fails, update GitHub Secrets
```

### Issue: Site shows old content after deploy

**Cause**: CloudFront cache not invalidated  
**Fix**:

```bash
aws cloudfront create-invalidation \
  --distribution-id YOUR_ID \
  --paths "/*"
```

### Issue: CloudFront says "Access Denied"

**Cause**: S3 bucket policy not configured correctly  
**Fix**:

1. Verify OAI is correct in bucket policy
2. Ensure S3 block public access is enabled
3. Check CloudFront origin access setting

### Issue: Domain doesn't resolve

**Check**:

1. Route53 A record points to CloudFront (not S3 directly)
2. DNS propagation (can take 15 min - 48 hours)
3. CloudFront distribution status is "Deployed"

```bash
# Check DNS (should resolve to CloudFront)
dig auditik.com.br
nslookup auditik.com.br
```

## 📞 Support

- **AWS Support**: https://support.aws.amazon.com/
- **GitHub Actions Docs**: https://docs.github.com/en/actions
- **CloudFront Docs**: https://docs.aws.amazon.com/cloudfront/

---

**Deployment Checklist**:

- [ ] AWS infrastructure (S3, CloudFront, Route53) configured
- [ ] GitHub Secrets added to repository
- [ ] `INDEXNOW_KEY` secret set (IndexNow post-deploy ping)
- [ ] DNS pointing to CloudFront
- [ ] GitHub Actions workflow passing
- [ ] Site accessible at auditik.com.br
- [ ] CloudFront showing as "Deployed"
- [ ] Sitemap submitted to Google Search Console
- [ ] After deploy: `https://auditik.com.br/{INDEXNOW_KEY}.txt` returns the key

**Ready to deploy!** 🚀
