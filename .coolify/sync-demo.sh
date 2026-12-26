#!/bin/bash
set -euo pipefail

repository=https://github.com/rjborba/zezinho.git
branch=coolify/demo
service=byobxxejksvtnbkkzio4ocv0
app="app-$service"
public_url=https://zezinho-demo.168-75-100-34.sslip.io

docker() { sudo -n docker "$@"; }
running_revision() {
  docker inspect -f '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$app" 2>/dev/null || true
}

sha="$(git ls-remote --exit-code "$repository" "refs/heads/$branch" | cut -f1)"
[[ "$sha" =~ ^[0-9a-f]{40}$ ]]
[[ "$(running_revision)" != "$sha" ]] || exit 0

# This repository is public. The checks API requires no credentials.
runs="$(curl --fail --silent --show-error --max-time 15 --get \
  --data-urlencode "head_sha=$sha" --data-urlencode "branch=$branch" --data-urlencode "event=push" \
  https://api.github.com/repos/rjborba/zezinho/actions/workflows/coolify-demo.yml/runs)"
if ! python3 -c '
import json, sys
commit = sys.argv[1]
runs = json.load(sys.stdin)["workflow_runs"]
sys.exit(not runs or runs[0]["head_sha"] != commit or runs[0]["conclusion"] != "success")
' "$sha" <<< "$runs"; then
  printf 'Aguardando checks do GitHub para %.12s\n' "$sha"
  exit 0
fi

# Resolve the exact approved Git revision. Coolify builds it on the VPS
# and replaces the Next.js component while keeping Postgres and its volume.
docker exec -e "ZEZINHO_DEPLOY_SHA=$sha" -e "ZEZINHO_COOLIFY_SERVICE=$service" coolify php artisan tinker --execute='
$sha = getenv("ZEZINHO_DEPLOY_SHA");
if (!preg_match("/\A[0-9a-f]{40}\z/", $sha)) { throw new \RuntimeException("Invalid revision"); }
$service = \App\Models\Service::whereUuid(getenv("ZEZINHO_COOLIFY_SERVICE"))->firstOrFail();
$app = $service->applications()->where("name", "app")->firstOrFail();
$compose = \Symfony\Component\Yaml\Yaml::parse($service->docker_compose_raw);
$compose["services"]["app"]["build"] = [
    "context" => "https://github.com/rjborba/zezinho.git#".$sha,
    "dockerfile" => ".coolify/Dockerfile",
    "args" => ["ZEZINHO_SOURCE_SHA" => $sha],
];
$service->update(["docker_compose_raw" => \Symfony\Component\Yaml\Yaml::dump($compose, 10, 2)]);
$activity = \App\Actions\Service\DeployServiceApplication::run($app, false, true);
echo "Coolify activity ".$activity->id.PHP_EOL;'

for (( attempt=0; attempt < 80; attempt++ )); do
  if [[ "$(running_revision)" == "$sha" ]] &&
     [[ "$(docker inspect -f '{{.State.Health.Status}}' "$app" 2>/dev/null || true)" == healthy ]] &&
     curl --fail --silent --max-time 8 --output /dev/null "$public_url/itens"; then
    printf 'Deploy saudável para %s\n' "$sha"
    exit 0
  fi
  sleep 5
done
printf 'O Coolify não ficou saudável para %s no prazo de validação.\n' "$sha" >&2
exit 1
