namespace Grav8Workflow.Modules.Quadros;

public static class IconesListas
{
    public static readonly string[] Permitidos = ["inbox", "list", "circle", "clock", "play", "check", "flag", "archive", "bug", "wrench", "rocket", "star"];
    public static string? Validar(string? icone)
    {
        if (string.IsNullOrEmpty(icone)) return null;
        if (!Permitidos.Contains(icone, StringComparer.Ordinal)) throw new ArgumentException("Ícone inválido.");
        return icone;
    }
}
