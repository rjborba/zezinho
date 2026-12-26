import hashlib
import hmac
import json
import os
import re
import urllib.error
import urllib.request
import uuid

REPOSITORY = 'rjborba/zezinho'
WEBHOOK_URL = 'https://zezinho.168-75-100-34.sslip.io/_deploy/zezinho'
ALLOWED_REFS = {'refs/heads/main', 'refs/heads/ops/coolify-native-deploy'}


def make_delivery(ref, sha, secret):
    if ref not in ALLOWED_REFS or not re.fullmatch(r'[0-9a-f]{40}', sha) or not secret:
        raise ValueError('Missing secret or invalid deployment ref/revision')
    body = json.dumps({'ref': ref, 'after': sha, 'repository': {'full_name': REPOSITORY}}, separators=(',', ':')).encode()
    signature = hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()
    headers = {
        'Content-Type': 'application/json', 'Accept': 'application/json',
        'X-GitHub-Event': 'push', 'X-GitHub-Delivery': str(uuid.uuid4()),
        'X-Hub-Signature-256': 'sha256=' + signature,
    }
    return body, headers


def select_deployment(data, target):
    if not isinstance(data, list):
        raise ValueError('Unexpected deploy response')
    matched = [r.get('deployment_uuid') for r in data if isinstance(r, dict)
               and r.get('status') == 'success' and r.get('application_uuid') == target
               and isinstance(r.get('deployment_uuid'), str)
               and re.fullmatch(r'[a-z0-9]+', r['deployment_uuid'])]
    if len(matched) != 1:
        raise ValueError('Coolify did not queue exactly one deployment for the intended app')
    return matched[0]


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def dispatch(ref, sha, secret, target):
    body, headers = make_delivery(ref, sha, secret)
    request = urllib.request.Request(WEBHOOK_URL, data=body, headers=headers, method='POST')
    # Refuse redirects so a misconfigured ingress cannot forward a signature.
    opener = urllib.request.build_opener(NoRedirect)
    with opener.open(request, timeout=20) as response:
        return select_deployment(json.load(response), target)


if __name__ == '__main__':
    try:
        deployment = dispatch(os.environ['GITHUB_REF'], os.environ['GITHUB_SHA'],
                              os.environ['COOLIFY_WEBHOOK_SECRET'], os.environ['COOLIFY_APPLICATION'])
    except urllib.error.HTTPError as exc:
        raise SystemExit(f'Coolify webhook returned HTTP {exc.code}') from None
    except (KeyError, ValueError, OSError) as exc:
        raise SystemExit(f'Deploy not queued: {type(exc).__name__}') from None
    print(f'Coolify queued deployment {deployment} for {os.environ["GITHUB_SHA"]}')
