// vdocmd-open.exe: opens a .vdocmd file rendered in the browser, fast.
// Compiled at install time by install.ps1 with the C# compiler that ships with
// the .NET Framework on every Windows 10/11 (csc.exe). Only this source ships.
// No console window (target winexe), no PowerShell, no Node, no server.
//
// It writes a small page (%TEMP%\vdocmd-open\<name>-<hash>\<name>.html) that holds
// the document and loads the viewer's script and styles from this folder
// (vdocmd-viewer.js, vdocmd-viewer.css, vdocmd-mermaid.js via vdocmd-page.html), then
// opens it with the default browser. The page and images are rewritten only
// when they changed. A second double-click on the same file within a few
// seconds does not open a second tab.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;

static class VdocmdOpen
{
    const int RepeatWindowMs = 4000;
    static readonly string Mark = "\uE000";

    [STAThread]
    static int Main(string[] args)
    {
        try { return Run(args); }
        catch (Exception e) { Show("vdocmd could not open the file:\n" + e.Message); return 1; }
    }

    static void Show(string msg)
    {
        try { System.Windows.Forms.MessageBox.Show(msg, "vdocmd"); } catch { }
    }

    static int Run(string[] args)
    {
        bool noOpen = false;
        string file = null;
        foreach (var a in args) { if (a == "--no-open") noOpen = true; else if (file == null) file = a; }
        if (file == null) { Show("Usage: vdocmd-open.exe <file.vdocmd>"); return 2; }
        string docPath = Path.GetFullPath(file);
        if (!File.Exists(docPath)) { Show("Cannot read " + docPath); return 2; }
        string here = AppDomain.CurrentDomain.BaseDirectory;
        string template = Path.Combine(here, "vdocmd-page.html");
        if (!File.Exists(template)) { Show("Viewer page template not found: " + template); return 2; }

        string docDir = Path.GetDirectoryName(docPath);
        string docName = Path.GetFileName(docPath);
        string hash = Sha1Hex(docPath.ToLowerInvariant()).Substring(0, 10);
        string stem = Regex.Replace(Path.GetFileNameWithoutExtension(docName), @"[^\w.-]+", "_");
        if (stem.Length == 0) stem = "document";
        string outDir = Path.Combine(Path.GetTempPath(), "vdocmd-open", stem + "-" + hash);
        string outPath = Path.Combine(outDir, stem + ".html");

        // One instance per document at a time; a repeat double-click waits here.
        using (var mutex = new Mutex(false, @"Local\vdocmd-open-" + hash))
        {
            try { mutex.WaitOne(10000); } catch (AbandonedMutexException) { }
            try
            {
                string src = ReadText(docPath);
                if (src.Contains(Mark)) { Show(docName + " contains the reserved character U+E000"); return 2; }
                string baseUrl = new Uri(here.EndsWith("\\") ? here : here + "\\").AbsoluteUri;
                string page = ReadText(template).Replace("__VDOCMD_BASE__", baseUrl);
                string insert = ThemeTags(src, docDir) +
                    "<script type=\"text/vdocmd\" id=\"vdocmd-src\" data-name=\"" + Attr(docName) + "\">\n" + Protect(src) + "</script>";
                page = page.Replace("<!--VDOCMD_SOURCE-->", insert);

                Directory.CreateDirectory(outDir);
                bool changed = WriteIfChanged(outPath, page);
                CopyImages(src, docDir, outDir);
                if (noOpen) { Console.WriteLine(outPath); return 0; }

                string stamp = Path.Combine(outDir, ".last-open");
                if (!changed && File.Exists(stamp))
                {
                    long last;
                    if (long.TryParse(File.ReadAllText(stamp), out last) &&
                        (DateTime.UtcNow.Ticks - last) / TimeSpan.TicksPerMillisecond < RepeatWindowMs)
                        return 0; // same page opened moments ago: don't open a second tab
                }
                File.WriteAllText(stamp, DateTime.UtcNow.Ticks.ToString());
                Process.Start(new ProcessStartInfo(outPath) { UseShellExecute = true });
                return 0;
            }
            finally { try { mutex.ReleaseMutex(); } catch { } }
        }
    }

    static string ReadText(string p)
    {
        string s = File.ReadAllText(p, new UTF8Encoding(false));
        return s.Length > 0 && s[0] == '\uFEFF' ? s.Substring(1) : s;
    }

    static bool WriteIfChanged(string path, string text)
    {
        byte[] bytes = new UTF8Encoding(false).GetBytes(text);
        if (File.Exists(path))
        {
            var fi = new FileInfo(path);
            if (fi.Length == bytes.Length)
            {
                byte[] old = File.ReadAllBytes(path);
                bool same = true;
                for (int i = 0; i < old.Length; i++) if (old[i] != bytes[i]) { same = false; break; }
                if (same) return false;
            }
        }
        File.WriteAllBytes(path, bytes);
        return true;
    }

    static string Sha1Hex(string s)
    {
        using (var sha = SHA1.Create())
        {
            var sb = new StringBuilder();
            foreach (var b in sha.ComputeHash(Encoding.UTF8.GetBytes(s))) sb.Append(b.ToString("x2"));
            return sb.ToString();
        }
    }

    // Same escape as scripts/build-viewer.js: "<" + U+E000 before "/script" or "!--".
    static string Protect(string t) { return Regex.Replace(t, "<(/script|!--)", "<" + Mark + "$1", RegexOptions.IgnoreCase); }
    static string Attr(string t) { return t.Replace("&", "&amp;").Replace("\"", "&quot;").Replace("<", "&lt;").Replace(">", "&gt;"); }

    // Theme files the document names (front matter theme: and ::: ... theme=), next to the document.
    static string ThemeTags(string src, string docDir)
    {
        var refs = new List<string>();
        var lines = Regex.Split(src, "\r?\n");
        if (lines.Length > 0 && lines[0].Trim() == "---")
        {
            for (int i = 1; i < lines.Length; i++)
            {
                string t = lines[i].Trim();
                if (t == "---" || t == "...") break;
                var m = Regex.Match(lines[i], @"^theme:\s*(.+?)\s*$");
                if (m.Success) refs.Add(m.Groups[1].Value.Trim('"', '\''));
            }
        }
        foreach (Match m in Regex.Matches(src, @"(?m)^\s*:{3,}.*?\btheme\s*=\s*(""[^""]*""|'[^']*'|[^\s}]+)"))
            refs.Add(m.Groups[1].Value.Trim('"', '\''));
        var seen = new HashSet<string>();
        var sb = new StringBuilder();
        string root = docDir.TrimEnd('\\') + "\\";
        foreach (var r in refs)
        {
            if (r.Length == 0 || !seen.Add(r)) continue;
            var cands = new List<string>();
            if (Regex.IsMatch(r, @"[\\/]"))
            {
                string rel = r.Replace('/', '\\');
                cands.Add(Path.Combine(docDir, rel));
                if (!rel.EndsWith(".json")) cands.Add(Path.Combine(docDir, rel + ".theme.json"));
            }
            else if (Regex.IsMatch(r, @"^[\w-]+$"))
            {
                cands.Add(Path.Combine(docDir, r + ".theme.json"));
                cands.Add(Path.Combine(docDir, r.ToLowerInvariant() + ".theme.json"));
            }
            foreach (var c in cands)
            {
                string full;
                try { full = Path.GetFullPath(c); } catch { continue; }
                if (!File.Exists(full)) continue;
                if (!full.StartsWith(root, StringComparison.OrdinalIgnoreCase)) break;
                string json = Compact(ReadText(full));
                if (!json.StartsWith("{")) break;
                sb.Append("<script type=\"application/json\" data-vd-theme-ref=\"")
                  .Append(Attr(Regex.Replace(r, @"[^\w./-]", "")))
                  .Append("\">").Append(Protect(json)).Append("</script>\n");
                break;
            }
        }
        return sb.ToString();
    }

    // Drop whitespace outside JSON strings (like JSON.stringify output).
    static string Compact(string json)
    {
        var sb = new StringBuilder(json.Length);
        bool inStr = false, esc = false;
        foreach (char ch in json)
        {
            if (inStr)
            {
                sb.Append(ch);
                if (esc) esc = false; else if (ch == '\\') esc = true; else if (ch == '"') inStr = false;
            }
            else if (ch == '"') { inStr = true; sb.Append(ch); }
            else if (ch != ' ' && ch != '\t' && ch != '\n' && ch != '\r') sb.Append(ch);
        }
        return sb.ToString();
    }

    // Copy local images the document references next to the page, only when changed.
    static void CopyImages(string src, string docDir, string outDir)
    {
        var refs = new List<string>();
        foreach (Match m in Regex.Matches(src, @"!\[[^\]]*\]\(\s*<?([^)\s>]+)>?")) refs.Add(m.Groups[1].Value);
        foreach (Match m in Regex.Matches(src, @"<img\b[^>]*\bsrc=[""']([^""']+)[""']", RegexOptions.IgnoreCase)) refs.Add(m.Groups[1].Value);
        foreach (var r in refs)
        {
            if (Regex.IsMatch(r, "^[a-z][a-z0-9+.-]*:", RegexOptions.IgnoreCase) || r.StartsWith("/") || r.StartsWith("\\")) continue;
            string rel = r;
            try { rel = Uri.UnescapeDataString(r); } catch { }
            rel = rel.Replace('/', '\\');
            // checked again after unescaping: %5C%5Cserver or C%3A would otherwise
            // name a network share or another drive
            if (rel.Contains("..") || rel.Contains(":") || rel.StartsWith("\\") || Path.IsPathRooted(rel)) continue;
            string from = Path.Combine(docDir, rel);
            if (!Path.GetFullPath(from).StartsWith(docDir.TrimEnd('\\') + "\\", StringComparison.OrdinalIgnoreCase)) continue;
            if (!File.Exists(from)) continue;
            string to = Path.Combine(outDir, rel);
            var fi = new FileInfo(from);
            var ti = new FileInfo(to);
            if (ti.Exists && ti.Length == fi.Length && ti.LastWriteTimeUtc == fi.LastWriteTimeUtc) continue;
            Directory.CreateDirectory(Path.GetDirectoryName(to));
            File.Copy(from, to, true);
            File.SetLastWriteTimeUtc(to, fi.LastWriteTimeUtc);
        }
    }
}
