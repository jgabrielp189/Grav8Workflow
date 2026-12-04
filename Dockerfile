# syntax=docker/dockerfile:1
FROM node:24-bookworm-slim AS frontend
WORKDIR /src/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM mcr.microsoft.com/dotnet/sdk:10.0-noble AS backend
WORKDIR /src
COPY global.json ./
COPY src/Grav8Workflow/Grav8Workflow.csproj src/Grav8Workflow/packages.lock.json src/Grav8Workflow/
RUN dotnet restore src/Grav8Workflow/Grav8Workflow.csproj --locked-mode
COPY src/Grav8Workflow/ src/Grav8Workflow/
RUN dotnet publish src/Grav8Workflow/Grav8Workflow.csproj -c Release --no-restore \
    -p:SkipFrontendBuild=true -p:UseAppHost=false -o /out
COPY --from=frontend /src/frontend/dist/ /out/wwwroot/

FROM mcr.microsoft.com/dotnet/aspnet:10.0-noble AS runtime
USER root
RUN apt-get update && apt-get install -y --no-install-recommends curl libfontconfig1 age \
    && rm -rf /var/lib/apt/lists/* \
    && mkdir -p /app /data/anexos /data/identity-keys \
    && chown -R app:app /app /data && chmod 700 /data /data/anexos /data/identity-keys
WORKDIR /app
COPY --from=backend --chown=app:app /out/ ./
ENV ASPNETCORE_HTTP_PORTS=8080 DOTNET_ENVIRONMENT=Production DOTNET_EnableDiagnostics=0
USER app
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
    CMD curl --fail --silent -H 'Host: localhost' http://127.0.0.1:8080/api/health >/dev/null || exit 1
ENTRYPOINT ["dotnet", "Grav8Workflow.dll"]
