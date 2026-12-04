using System.Text.RegularExpressions;
using AngleSharp.Html.Parser;
using Ganss.Xss;

namespace Grav8Workflow.Infrastructure.Text;

public sealed class TextoFormatado
{
    public (string Html, string Texto) Limpar(string? html)
    {
        if ((html?.Length ?? 0) > 50000) throw new ArgumentException("Descrição acima de 50.000 caracteres.");
        var sanitizer = new HtmlSanitizer();
        sanitizer.AllowedTags.Clear(); sanitizer.AllowedTags.UnionWith(["p", "br", "strong", "b", "em", "i", "u", "s", "del", "h1", "h2", "h3", "ul", "ol", "li", "a", "span", "blockquote"]);
        sanitizer.AllowedAttributes.Clear(); sanitizer.AllowedAttributes.UnionWith(["href", "style"]);
        sanitizer.AllowedCssProperties.Clear(); sanitizer.AllowedCssProperties.UnionWith(["color", "font-family", "font-size", "text-align"]);
        sanitizer.AllowedSchemes.Clear(); sanitizer.AllowedSchemes.UnionWith(["https", "http", "mailto"]);
        var document = new HtmlParser().ParseDocument("<body>" + sanitizer.Sanitize(html ?? "") + "</body>");
        foreach (var node in document.Body!.QuerySelectorAll("*"))
        {
            if (node.HasAttribute("style"))
            {
                var allowed = new List<string>();
                foreach (var declaration in node.GetAttribute("style")!.Split(';'))
                {
                    var pair = declaration.Split(':', 2); if (pair.Length != 2) continue;
                    var key = pair[0].Trim().ToLowerInvariant(); var value = pair[1].Trim().Trim('\'', '"');
                    if ((key == "color" && Regex.IsMatch(value, "^(#[0-9a-fA-F]{3,8}|rgb\\(\\s*\\d{1,3}\\s*,\\s*\\d{1,3}\\s*,\\s*\\d{1,3}\\s*\\))$")) ||
                        (key == "font-family" && new[] { "Arial", "Georgia", "Courier New" }.Contains(value, StringComparer.OrdinalIgnoreCase)) ||
                        (key == "font-size" && new[] { "12px", "14px", "16px", "18px", "24px", "32px" }.Contains(value)) ||
                        (key == "text-align" && new[] { "left", "center", "right", "justify" }.Contains(value))) allowed.Add($"{key}: {value}");
                }
                node.RemoveAttribute("style"); if (allowed.Count > 0) node.SetAttribute("style", string.Join("; ", allowed));
            }
            if (node.LocalName == "a")
            {
                var href = node.GetAttribute("href");
                if (!Uri.TryCreate(href, UriKind.Absolute, out var uri) || !new[] { "https", "http", "mailto" }.Contains(uri.Scheme)) node.RemoveAttribute("href");
                else { node.SetAttribute("rel", "noopener noreferrer nofollow"); node.SetAttribute("target", "_blank"); }
            }
        }
        var text = string.Join("\n", document.Body.ChildNodes.Select(n => n.TextContent)).Trim();
        if (text.Length > 10000) throw new ArgumentException("Descrição acima de 10.000 caracteres de texto.");
        return (document.Body.InnerHtml, text);
    }
    public static string DeTexto(string texto) => "<p>" + System.Net.WebUtility.HtmlEncode(texto).Replace("\n", "<br>") + "</p>";
}
