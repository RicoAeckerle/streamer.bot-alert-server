// Streamer.bot -> Alert-Server (v2)
// In eine Aktion "Alert senden" einfügen: Sub-Action  Core > C# > Execute C# Code
//
// Schickt den Alert-Namen und ALLE Variablen (Argumente) des Triggers an den Server.
// In der Verwaltung siehst du anschließend, welche Variablen angekommen sind,
// und kannst sie in der Text-Vorlage als {variable} verwenden.
//
// Alert-Name:
//   1. Argument "alertName" (per Set Argument gesetzt), sonst
//   2. Name des Triggers (z.B. "Follow" -> Alert "follow")
//
// Direktmodus (ohne angelegten Alert) geht weiterhin: alertVideo / alertText setzen.
//
// WICHTIG – Referenz "System.dll" (sonst Fehler CS0234 "Net does not exist in the namespace System"):
//   Im C#-Fenster unten auf den Reiter "References" -> Rechtsklick in die Liste -> "Add reference from file..."
//   -> C:\Windows\Microsoft.NET\Framework64\v4.0.30319\System.dll  -> danach "Compile".

using System;
using System.Globalization;
using System.IO;
using System.Net;
using System.Text;

public class CPHInline
{
    // >>> ANPASSEN: IP deines Unraid-Servers + Port des Containers
    private const string AlertUrl = "http://192.168.178.10:8787/alert";
    // >>> Nur bei Freigabe per Schlüssel (Verwaltung → Freigaben): Schlüssel hier eintragen, sonst leer lassen
    private const string AlertKey = "";

    public bool Execute()
    {
        string name = FirstArg("alertName", "triggerName", "__source");

        var sb = new StringBuilder();
        sb.Append("{\"alert\":").Append(Json(name)).Append(",\"vars\":{");
        bool first = true;
        foreach (var kv in args)
        {
            if (kv.Value == null || kv.Key == "alertName") continue;
            string val;
            if (!TryFormat(kv.Value, out val)) continue;
            if (val.Length > 1000) val = val.Substring(0, 1000);
            if (!first) sb.Append(',');
            first = false;
            sb.Append(Json(kv.Key)).Append(':').Append(Json(val));
        }
        sb.Append("}}");

        try
        {
            var req = (HttpWebRequest)WebRequest.Create(AlertUrl);
            req.Method = "POST";
            req.ContentType = "application/json; charset=utf-8";
            req.Timeout = 3000;
            if (!string.IsNullOrEmpty(AlertKey)) req.Headers["X-Alert-Key"] = AlertKey;
            req.ReadWriteTimeout = 3000;

            byte[] data = Encoding.UTF8.GetBytes(sb.ToString());
            req.ContentLength = data.Length;
            using (var s = req.GetRequestStream())
                s.Write(data, 0, data.Length);

            using (var resp = (HttpWebResponse)req.GetResponse())
            using (var r = new StreamReader(resp.GetResponseStream()))
                CPH.LogInfo("[Alert] " + name + " gesendet: " + r.ReadToEnd());

            return true;
        }
        catch (WebException ex)
        {
            string detail = ex.Message;
            if (ex.Response != null)
            {
                using (var r = new StreamReader(ex.Response.GetResponseStream()))
                    detail += " | " + r.ReadToEnd();
            }
            CPH.LogWarn("[Alert] " + name + " fehlgeschlagen: " + detail);
            return false;
        }
    }

    private string FirstArg(params string[] names)
    {
        foreach (var n in names)
        {
            object v;
            if (args.TryGetValue(n, out v) && v != null && v.ToString().Trim() != "")
                return v.ToString().Trim();
        }
        return "";
    }

    // Nur einfache Werte übertragen (Text, Zahlen, Ja/Nein, Datum) – Listen/Objekte überspringen
    private static bool TryFormat(object v, out string s)
    {
        s = null;
        if (v is string) { s = (string)v; return true; }
        if (v is bool) { s = (bool)v ? "true" : "false"; return true; }
        if (v is DateTime) { s = ((DateTime)v).ToString("yyyy-MM-dd HH:mm:ss"); return true; }
        if (v is Enum) { s = v.ToString(); return true; }
        if (v.GetType().IsPrimitive || v is decimal)
        {
            s = Convert.ToString(v, CultureInfo.InvariantCulture);
            return true;
        }
        return false;
    }

    private static string Json(string s)
    {
        if (s == null) return "\"\"";
        var sb = new StringBuilder("\"");
        foreach (char c in s)
        {
            switch (c)
            {
                case '"': sb.Append("\\\""); break;
                case '\\': sb.Append("\\\\"); break;
                case '\n': sb.Append("\\n"); break;
                case '\r': sb.Append("\\r"); break;
                case '\t': sb.Append("\\t"); break;
                default:
                    if (c < 0x20) sb.Append("\\u").Append(((int)c).ToString("x4"));
                    else sb.Append(c);
                    break;
            }
        }
        return sb.Append('"').ToString();
    }
}
