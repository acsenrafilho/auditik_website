#!/usr/bin/env bash
# Force HTTP on the apex to a single 301.
#
# The viewer-request function never sees cloudfront-forwarded-proto, so plain
# HTTP on auditik.com.br was served as 200. Behaviors that associate that
# function use ViewerProtocolPolicy redirect-to-https: CloudFront answers
# http://auditik.com.br with one 301 to https://auditik.com.br before the
# function runs. http://www then takes two hops (https://www, then the
# function 301s to the apex). Behaviors without the function are left unchanged.
#
# Usage:
#   CLOUDFRONT_DISTRIBUTION_ID=E... ./scripts/ensure-cloudfront-viewer-protocol.sh
#
set -euo pipefail

DISTRIBUTION_ID="${CLOUDFRONT_DISTRIBUTION_ID:-}"

if [[ -z "${DISTRIBUTION_ID}" ]]; then
  echo "CLOUDFRONT_DISTRIBUTION_ID is required." >&2
  exit 2
fi

if ! command -v jq >/dev/null 2>&1; then
  echo "jq is required." >&2
  exit 2
fi

tmp="$(mktemp)"
aws cloudfront get-distribution-config --id "${DISTRIBUTION_ID}" >"${tmp}"
etag="$(jq -r '.ETag' "${tmp}")"

jq '
  def has_viewer_fn:
    ((.FunctionAssociations.Items // [])
      | map(select(.EventType == "viewer-request"))
      | length) > 0;
  def force_https:
    if has_viewer_fn and .ViewerProtocolPolicy != "redirect-to-https"
    then .ViewerProtocolPolicy = "redirect-to-https"
    else .
    end;
  .DistributionConfig
  | .DefaultCacheBehavior |= force_https
  | if ((.CacheBehaviors.Quantity // 0) > 0)
    then .CacheBehaviors.Items |= map(force_https)
    else .
    end
' "${tmp}" >"${tmp}.config"

if cmp -s <(jq -S '.DistributionConfig' "${tmp}") <(jq -S '.' "${tmp}.config"); then
  echo "Distribution ${DISTRIBUTION_ID} already redirects HTTP to HTTPS where a viewer-request function is attached."
  rm -f "${tmp}" "${tmp}.config"
  exit 0
fi

aws cloudfront update-distribution \
  --id "${DISTRIBUTION_ID}" \
  --if-match "${etag}" \
  --distribution-config "file://${tmp}.config" >/dev/null

rm -f "${tmp}" "${tmp}.config"
echo "Viewer protocol policy set to redirect-to-https where a viewer-request function is attached (${DISTRIBUTION_ID})."
