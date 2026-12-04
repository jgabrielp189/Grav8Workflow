using System.Net;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.Extensions.FileProviders;

namespace Grav8Workflow.Infrastructure.Hospedagem;

public static class ConfiguracaoHospedagem
{
    public static void AddSegredosDocker(this ConfigurationManager configuration)
    {
        const string directory = "/run/secrets";
        if (!Directory.Exists(directory)) return; // Visual Studio/User Secrets continuam funcionando.
        configuration.AddKeyPerFile(options =>
        {
            options.FileProvider = new PhysicalFileProvider(directory);
            options.Optional = true;
            options.IgnoreCondition = name => name.EndsWith(".pfx", StringComparison.OrdinalIgnoreCase) || name.StartsWith('.');
        });
    }

    public static void AddProxyConfiavel(this WebApplicationBuilder builder)
    {
        builder.Services.AddHttpsRedirection(o => o.HttpsPort = 443);
        if (!builder.Configuration.GetValue<bool>("Proxy:Habilitado")) return;
        var enderecos = builder.Configuration.GetSection("Proxy:Conhecidos").Get<string[]>() ?? [];
        if (enderecos.Length == 0 || enderecos.Any(x => !IPAddress.TryParse(x, out var ip) || ip.Equals(IPAddress.Any) || ip.Equals(IPAddress.IPv6Any)))
            throw new InvalidOperationException("Informe os IPs exatos dos proxies confiáveis em Proxy:Conhecidos.");
        builder.Services.Configure<ForwardedHeadersOptions>(o =>
        {
            o.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
            o.ForwardLimit = 1;
            o.RequireHeaderSymmetry = true;
            o.KnownIPNetworks.Clear();
            o.KnownProxies.Clear();
            foreach (var endereco in enderecos) o.KnownProxies.Add(IPAddress.Parse(endereco));
        });
    }
}
