# Publicar update do AMRtools (GitHub Releases)

Repo: https://github.com/daviamr/amrtools-releases

## 1. Build

```powershell
cd C:\RagnaFuture\Autopot
# Bump Version no Autopot.csproj (ex.: 1.0.1) ANTES do publish
dotnet publish -c Release -r win-x86 --self-contained true -p:PublishSingleFile=true -o .\publish
```

## 2. Release no GitHub

1. Abra https://github.com/daviamr/amrtools-releases/releases/new
2. Tag: `v1.0.3` (mesma versão do `.csproj`, com `v`)
3. Title: `4MR Tools 1.0.3`
4. Anexe o arquivo: `Autopot\publish\4MR Tools.exe` (espaço ou `4MR.Tools.exe` — a API aceita os dois)
5. Publish release

No Render, defina `GITHUB_TOKEN` (classic, scope `public_repo` ou um fine-grained read de `daviamr/amrtools-releases`). Sem token, o IP compartilhado do Render toma 403/502 no GitHub e o client antigo não mostra o diálogo de update.

## 3. Conferir API

Com a API + ngrok no ar:

```text
GET https://SUA-URL/v1/update?current=1.0.1
```

Deve retornar `updateAvailable: true` e `downloadUrl` apontando pro GitHub.

## 4. Client

Usuários com versão antiga abrem o app → diálogo de update → baixam → reinicia como `4MR Tools.exe`
(remove o `AMRtools.exe` antigo automaticamente).
