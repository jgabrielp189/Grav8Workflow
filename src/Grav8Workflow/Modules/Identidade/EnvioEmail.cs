using System.Net;
using MailKit.Net.Smtp;
using MailKit.Security;
using MimeKit;
using MailKit;

namespace Grav8Workflow.Modules.Identidade;

public sealed class EnvioEmail(IConfiguration configuration, IWebHostEnvironment environment)
{
    public bool Configurado => !string.IsNullOrWhiteSpace(configuration["Email:Host"]) &&
        MailboxAddress.TryParse(configuration["Email:Remetente"], out _) &&
        (string.IsNullOrEmpty(configuration["Email:Usuario"]) || !string.IsNullOrEmpty(configuration["Email:Senha"]));

    public async Task Enviar(string destinatario, string codigo, FinalidadeCodigo finalidade, CancellationToken token)
    {
        if (!Configurado) throw new IdentidadeException("Envio de e-mail não configurado. Use login e senha por enquanto.", 503);
        var host = configuration["Email:Host"]!;
        var local = host == "localhost" || (IPAddress.TryParse(host, out var ip) && IPAddress.IsLoopback(ip));
        var mode = configuration["Email:Seguranca"] == "SslOnConnect" ? SecureSocketOptions.SslOnConnect : SecureSocketOptions.StartTls;
        if (environment.IsDevelopment() && local && configuration.GetValue<bool>("Email:PermitirLocalSemTls")) mode = SecureSocketOptions.None;
        var message = new MimeMessage();
        message.From.Add(MailboxAddress.Parse(configuration["Email:Remetente"]!));
        message.To.Add(MailboxAddress.Parse(destinatario));
        message.Subject = finalidade == FinalidadeCodigo.Login ? "Código de acesso · Grav8Workflow" : "Verifique seu e-mail · Grav8Workflow";
        message.Body = new TextPart("plain") { Text = $"Seu código é {codigo}. Ele expira em 5 minutos e só pode ser usado uma vez. Se você não solicitou, ignore esta mensagem." };
        using var client = new SmtpClient { Timeout = 15000 };
        await client.ConnectAsync(host, configuration.GetValue("Email:Porta", 587), mode, token);
        if (!string.IsNullOrEmpty(configuration["Email:Usuario"]))
            await client.AuthenticateAsync(configuration["Email:Usuario"]!, configuration["Email:Senha"]!, token);
        await client.SendAsync(message, token);
        await client.DisconnectAsync(true, token);
    }
}
