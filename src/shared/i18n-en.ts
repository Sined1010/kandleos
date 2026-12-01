// English texts for the German keys used with t() and msg() (see i18n.ts). Grouped by the area they appear in.
export const EN: Record<string, string> = {
  // Comprehensive analysis (main process)
  'uv-Download fehlgeschlagen (HTTP {status})': 'uv download failed (HTTP {status})',
  'uv-Download beschädigt (Prüfsumme falsch)': 'uv download corrupted (checksum mismatch)',
  'uv nach dem Entpacken nicht gefunden': 'uv not found after unpacking',
  'Die umfassende Analyse gibt es nur für Windows und Linux (x64).':
    'The comprehensive analysis is only available for Windows and Linux (x64).',
  'Unbekannter Schlüssel': 'Unknown key',
  'Ungültiger Schlüssel': 'Invalid key',
  'Ungültige Anfrage für die Analyse': 'Invalid analysis request',
  'Die umfassende Analyse ist noch nicht eingerichtet': 'The comprehensive analysis is not set up yet',
  'Es läuft bereits eine Analyse': 'An analysis is already running',
  'Kein API-Key für {provider} hinterlegt': 'No API key saved for {provider}',
  Abgebrochen: 'Canceled',
  'Analyse beendet mit Code {code}': 'Analysis exited with code {code}',
  'Lade uv …': 'Downloading uv …',
  'Lade Python {version} …': 'Downloading Python {version} …',
  'Installiere TradingAgents {version} …': 'Installing TradingAgents {version} …',

  // Forecast and price data (main process)
  'Modell-Download fehlgeschlagen (HTTP {status})': 'Model download failed (HTTP {status})',
  'Modell-Download beschädigt (Prüfsumme falsch)': 'Model download corrupted (checksum mismatch)',
  'Ungültige Prognose-Anfrage': 'Invalid forecast request',
  'Ungültige Prognose-Gruppen': 'Invalid forecast groups',
  'Zu wenige Kursdaten für eine Prognose (mindestens {min} Kerzen)':
    'Not enough price data for a forecast (at least {min} candles)',
  'Symbol nicht gefunden – Tipp: Firmenname in die Suche eingeben':
    'Symbol not found. Tip: type the company name into the search',
  'Ungültiges Symbol: {symbol}': 'Invalid symbol: {symbol}',
  'Keine Kursdaten für {symbol}': 'No price data for {symbol}',
  'Ungültiger Timeframe: {tf}': 'Invalid timeframe: {tf}',
  'Ungültiges Key-Format': 'Invalid key format',
  'API-Key ungültig': 'Invalid API key',
  'Yahoo: kein Kurs für {symbol}': 'Yahoo: no price for {symbol}',
  'Finnhub nicht erreichbar': 'Finnhub unreachable',
  'Finnhub-Fehler': 'Finnhub error',
  'Binance: {symbol} nicht gefunden (HTTP {status})': 'Binance: {symbol} not found (HTTP {status})',

  // About dialog
  'Willkommen bei KandleOS': 'Welcome to KandleOS',
  'Über KandleOS': 'About KandleOS',
  Schließen: 'Close',
  'Keine Anlageberatung': 'Not investment advice',
  'KandleOS ist ein Werkzeug zur technischen Chartanalyse. Indikatoren, Zeichnungen, die Kursprognose (Chronos-2) und die umfassende Analyse mit TradingAgents (Texte von Sprachmodellen, die irren können) sind Hilfsmittel und':
    'KandleOS is a tool for technical chart analysis. Indicators, drawings, the price forecast (Chronos-2) and the comprehensive analysis with TradingAgents (texts from language models, which can be wrong) are aids and',
  'keine Anlageberatung': 'not investment advice',
  'und keine Kauf- oder Verkaufsempfehlung. Alle Kurse ohne Gewähr: Daten können verzögert, unvollständig oder fehlerhaft sein. Die Nutzung erfolgt auf eigenes Risiko; Anlageentscheidungen triffst du selbst.':
    'or a recommendation to buy or sell. All prices without guarantee: data may be delayed, incomplete or wrong. Use at your own risk; investment decisions are yours alone.',
  Datenschutz: 'Privacy',
  'Binance – Kryptokurse': 'Binance – crypto prices',
  'Deutsche Börse und Wikidata – ISIN und WKN in den Infos zu einem Wert; die Xetra-Liste lädt, sobald du in der Suche eine Ziffer tippst oder bei eingeschalteten Events einen deutschen Wert öffnest (fehlt er darin, wird Wikidata gefragt); bei eingeschalteten Events fragt die App Wikidata außerdem für Werte ohne Insider-Quelle nach einer US-Notierung':
    'Deutsche Börse and Wikidata – ISIN and WKN in the info on a symbol; the Xetra list loads once you type a digit into the search or, with events switched on, open a German stock (if it is not on the list, Wikidata is asked); with events switched on, the app also asks Wikidata for a US listing of stocks without an insider source',
  'Hugging Face – einmaliger Download des Prognosemodells beim ersten Klick auf „Prognose“':
    'Hugging Face – one-time download of the forecast model on the first click on “Forecast”',
  'Nur wenn du die': 'Only when you set up and start the',
  'umfassende Analyse mit TradingAgents': 'comprehensive analysis with TradingAgents',
  'einrichtest und startest: Beim Einrichten lädt KandleOS Python und TradingAgents von GitHub und dem Python-Paketindex (PyPI). Bei jeder Analyse gehen das Symbol und die gesammelten Markt-, Nachrichten- und Unternehmensdaten an den von dir gewählten KI-Anbieter (Anthropic, OpenAI, Google, DeepSeek oder Alibaba; mit Ollama oder LM Studio bleibt die KI auf deinem Rechner). Die Daten holt TradingAgents u. a. von Yahoo Finance, SEC EDGAR, Reddit, StockTwits, Polymarket und – mit eigenem Key – FRED. Deine API-Keys werden verschlüsselt gespeichert und nur an das lokale Analyseprogramm übergeben.':
    'does more data leave your computer. During setup, KandleOS downloads Python and TradingAgents from GitHub and the Python Package Index (PyPI). With each analysis, the symbol and the collected market, news and company data go to the AI provider you chose (Anthropic, OpenAI, Google, DeepSeek or Alibaba; with Ollama or LM Studio the AI stays on your computer). TradingAgents gets its data from Yahoo Finance, SEC EDGAR, Reddit, StockTwits, Polymarket and, with your own key, FRED, among others. Your API keys are stored encrypted and only passed to the local analysis program.',
  'Datenquellen und Marken': 'Data sources and trademarks',
  'Kursdaten stammen von den genannten Anbietern und unterliegen deren Nutzungsbedingungen. Charts: TradingView Lightweight Charts™, Copyright (c) 2025 TradingView, Inc. (Apache-2.0),':
    'Price data comes from the providers named above and is subject to their terms of use. Charts: TradingView Lightweight Charts™, Copyright (c) 2025 TradingView, Inc. (Apache-2.0),',
  'Prognosemodell: Amazon Chronos-2 (Apache-2.0) als ONNX-Export von sktime. Umfassende Analyse: TradingAgents von Tauric Research (Apache-2.0), bei Bedarf installiert mit uv von Astral (MIT/Apache-2.0). Alle Marken gehören ihren jeweiligen Inhabern; KandleOS steht in keiner Verbindung zu diesen Unternehmen.':
    'Forecast model: Amazon Chronos-2 (Apache-2.0) as an ONNX export by sktime. Comprehensive analysis: TradingAgents by Tauric Research (Apache-2.0), installed on demand with uv by Astral (MIT/Apache-2.0). All trademarks belong to their respective owners; KandleOS is not affiliated with these companies.',
  Lizenzen: 'Licenses',
  'KandleOS ist freie Software: Du darfst es unter den Bedingungen der GNU General Public License, Version 3 oder (nach deiner Wahl) jeder späteren Version, weitergeben und verändern. Es wird ohne jede Gewährleistung bereitgestellt. Der Lizenztext liegt als LICENSE.txt im Programmordner und unter':
    'KandleOS is free software: you can redistribute it and/or modify it under the terms of the GNU General Public License, version 3 or (at your option) any later version. It comes without any warranty. The license text is in LICENSE.txt in the program folder and at',
  'KandleOS nutzt Open-Source-Software, u. a. Electron, React und Lightweight Charts.':
    'KandleOS uses open-source software, including Electron, React and Lightweight Charts.',
  'Lizenzen von Drittanbietern anzeigen': 'Show third-party licenses',
  'Quellcode:': 'Source code:',

  // Comprehensive analysis panel
  Kaufen: 'Buy',
  Übergewichten: 'Overweight',
  Halten: 'Hold',
  Untergewichten: 'Underweight',
  Verkaufen: 'Sell',
  Entscheidung: 'Decision',
  Markt: 'Market',
  Stimmung: 'Sentiment',
  Nachrichten: 'News',
  Fundamental: 'Fundamentals',
  Debatte: 'Debate',
  Risiko: 'Risk',
  'Der API-Key wurde vom Anbieter abgelehnt. Bitte in „Einrichten“ prüfen.':
    'The provider rejected the API key. Please check it under “Set up”.',
  'Beim Anbieter fehlt Guthaben oder das Kontingent ist aufgebraucht.':
    'Your account at the provider is out of credit or its quota is used up.',
  'Der Anbieter ist ausgelastet oder das Anfragelimit ist erreicht. Später erneut versuchen.':
    'The provider is overloaded or the rate limit was reached. Try again later.',
  'Der KI-Dienst ist nicht erreichbar (bei Ollama oder LM Studio: läuft der Server?).':
    'The AI service cannot be reached (with Ollama or LM Studio: is the server running?).',
  'Das gewählte Modell gibt es beim Anbieter nicht. Bitte in „Einrichten“ ändern.':
    'The chosen model does not exist at the provider. Please change it under “Set up”.',
  'Das Modell hat zu wenig Kontext für diese Analyse. In LM Studio oder Ollama die Kontextlänge deutlich erhöhen (je nach Modell 16.000 bis 48.000 oder mehr) oder ein Modell mit größerem Kontext wählen.':
    'The model has too little context for this analysis. Raise the context length in LM Studio or Ollama well above the default (16,000 to 48,000 or more, depending on the model) or choose a model with a larger context.',
  'Umfassende Analyse': 'Comprehensive analysis',
  'mit TradingAgents · {symbol}': 'with TradingAgents · {symbol}',
  Einrichten: 'Set up',
  'Umfassende Analyse einrichten': 'Set up comprehensive analysis',
  'Analyse von {symbol} läuft · {time}': 'Analyzing {symbol} · {time}',
  'Starte …': 'Starting …',
  '{calls} Modellaufrufe · {in} Tokens rein · {out} raus': '{calls} model calls · {in} tokens in · {out} out',
  Abbrechen: 'Cancel',
  'Prüfe …': 'Checking …',
  'Für {provider} ist noch kein API-Key hinterlegt.': 'No API key saved for {provider} yet.',
  '{analysts} Analysten · {rounds} Debattenrunde(n)': '{analysts} analysts · {rounds} debate round(s)',
  '{symbol} analysieren': 'Analyze {symbol}',
  'Dauert einige Minuten und kostet beim Anbieter Guthaben. Daten bis heute; keine Anlageberatung.':
    'Takes a few minutes and uses credit at the provider. Data up to today; not investment advice.',
  'Dauert einige Minuten. Daten bis heute; keine Anlageberatung.':
    'Takes a few minutes. Data up to today; not investment advice.',
  'Gespeicherte Analysen': 'Saved analyses',
  'Ohne klares Urteil': 'No clear verdict',
  Kursziel: 'Price target',
  'Horizont: {horizon}': 'Horizon: {horizon}',
  Einstieg: 'Entry',
  Position: 'Position',
  'Kursziel, Einstieg und Stop im Chart zeigen': 'Show price target, entry and stop in the chart',
  '{calls} Modellaufrufe · {tokens} Tokens': '{calls} model calls · {tokens} tokens',
  Berichte: 'Reports',
  'Vier Analysten sammeln Daten': 'Four analysts gather data',
  'Chart und Indikatoren, Stimmung (Reddit, StockTwits), Nachrichten und Fundamentaldaten wie Bilanzen.':
    'Chart and indicators, sentiment (Reddit, StockTwits), news and fundamentals such as balance sheets.',
  'Bull und Bear debattieren': 'Bull and bear debate',
  'Ein Optimist und ein Skeptiker streiten über Chancen und Risiken.':
    'An optimist and a skeptic argue over opportunities and risks.',
  'Ein Trader macht einen Plan': 'A trader makes a plan',
  'Kaufen, halten oder verkaufen, mit Einstieg, Stop-Loss und Positionsgröße.':
    'Buy, hold or sell, with entry, stop-loss and position size.',
  'Drei Risiko-Prüfer hinterfragen ihn': 'Three risk reviewers challenge it',
  'Offensiv, neutral und vorsichtig.': 'Aggressive, neutral and conservative.',
  'Der Portfolio-Manager entscheidet': 'The portfolio manager decides',
  'Einschätzung in fünf Stufen, Kursziel und Zeithorizont.':
    'Rating on a five-step scale, price target and time horizon.',
  Methode: 'Method',
  'Statistisches Modell (Chronos-2) aus dem Kursverlauf': 'Statistical model (Chronos-2) from the price history',
  'Sprachmodelle lesen Daten, Nachrichten und Zahlen': 'Language models read data, news and figures',
  Ergebnis: 'Result',
  'Kursverlauf mit Wahrscheinlichkeitsfächer': 'Price path with probability fan',
  'Einschätzung, Kursziel, Trade-Plan und Berichte': 'Rating, price target, trade plan and reports',
  Dauer: 'Duration',
  Sekunden: 'Seconds',
  'Einige Minuten': 'A few minutes',
  Kosten: 'Cost',
  'Kostenlos, läuft lokal': 'Free, runs locally',
  'Eigener API-Key (kostet je Analyse) oder lokal mit Ollama oder LM Studio':
    'Your own API key (costs per analysis) or locally with Ollama or LM Studio',
  'Ein Team aus KI-Agenten analysiert {symbol}': 'A team of AI agents analyzes {symbol}',
  'Wie in einem Analystenhaus prüfen mehrere spezialisierte KI-Agenten die Aktie oder Kryptowährung, diskutieren das Für und Wider und schreiben einen ausführlichen Bericht mit Einschätzung. Grundlage ist das Open-Source-Projekt TradingAgents.':
    'Like in a research firm, several specialized AI agents examine the stock or cryptocurrency, debate the pros and cons and write a detailed report with a rating. It is based on the open-source project TradingAgents.',
  'So läuft eine Analyse': 'How an analysis works',
  'Das bekommst du': 'What you get',
  'Dazu Kursziel und Zeithorizont, Einstieg und Stop-Loss als Linien im Chart sowie alle Einzelberichte zum Nachlesen. Jede Analyse wird gespeichert.':
    'Plus price target and time horizon, entry and stop-loss as lines in the chart, and every individual report to read. Each analysis is saved.',
  'Unterschied zur KI-Prognose': 'Difference from the AI forecast',
  'KI-Prognose': 'AI forecast',
  'Was du brauchst': 'What you need',
  'Einen API-Key': 'An API key',
  'von Anthropic (Claude), OpenAI, Google, DeepSeek oder Alibaba (Qwen). Jede Analyse kostet dort Guthaben, weil viele Modellaufrufe nötig sind.':
    'from Anthropic (Claude), OpenAI, Google, DeepSeek or Alibaba (Qwen). Each analysis uses credit there, because it needs many model calls.',
  'Oder Ollama oder LM Studio': 'Or Ollama or LM Studio',
  'für KI auf dem eigenen Rechner: kostenlos und offline, aber langsamer und mit schwächeren Ergebnissen; braucht einen leistungsstarken PC.':
    'for AI on your own computer: free and offline, but slower and with weaker results; needs a powerful PC.',
  'Einmalig rund 350 MB': 'A one-time download',
  'Download (Python und TradingAgents). Alles bleibt im Datenordner von KandleOS und lässt sich jederzeit wieder entfernen.':
    'of about 350 MB (Python and TradingAgents). Everything stays in the KandleOS data folder and can be removed at any time.',
  'Bei einer Analyse gehen das Symbol und die gesammelten Daten an den gewählten KI-Anbieter. Die Kurs- und Unternehmensdaten holt TradingAgents u. a. von Yahoo Finance, auch wenn in KandleOS eine andere Kursquelle gewählt ist. Sprachmodelle können sich irren – die Analyse ist keine Anlageberatung. TradingAgents ist ein Open-Source-Projekt von Tauric Research (Apache-2.0); KandleOS ist kein offizielles Produkt dieses Projekts.':
    'During an analysis, the symbol and the collected data go to the chosen AI provider. TradingAgents fetches prices and company data from Yahoo Finance among others, even if another price source is chosen in KandleOS. Language models can be wrong, and the analysis is not investment advice. TradingAgents is an open-source project by Tauric Research (Apache-2.0); KandleOS is not an official product of that project.',

  // Comprehensive analysis setup
  gespeichert: 'saved',
  '•••••••• (neu eingeben zum Ersetzen)': '•••••••• (enter a new one to replace it)',
  'API-Key einfügen': 'Paste API key',
  Speichern: 'Save',
  'Key entfernen': 'Remove key',
  '{label} entfernen': 'Remove {label}',
  'Python-Umgebung der umfassenden Analyse entfernen? Gespeicherte Keys und Analysen bleiben erhalten.':
    'Remove the Python environment of the comprehensive analysis? Saved keys and analyses are kept.',
  'Umfassende Analyse mit TradingAgents einrichten': 'Set up comprehensive analysis with TradingAgents',
  'Ein Team aus KI-Agenten (TradingAgents, Open Source) analysiert Technik, Stimmung, Nachrichten und Fundamentaldaten, diskutiert Chancen und Risiken und gibt eine Einschätzung mit Kursziel. Keine Anlageberatung.':
    'A team of AI agents (TradingAgents, open source) analyzes technicals, sentiment, news and fundamentals, debates opportunities and risks and gives a rating with a price target. Not investment advice.',
  '1 · Programm': '1 · Program',
  'TradingAgents {version} ist eingerichtet': 'TradingAgents {version} is set up',
  Entfernen: 'Remove',
  'Lade Installationsprogramm (uv) …': 'Downloading installer (uv) …',
  'Lade Python …': 'Downloading Python …',
  'Installiere TradingAgents …': 'Installing TradingAgents …',
  'Einmalig wird eine eigene Python-Umgebung mit TradingAgents im Datenordner von KandleOS angelegt (rund 350 MB, je nach Verbindung ein paar Minuten). Am System wird nichts installiert.':
    'A separate Python environment with TradingAgents is created once in the KandleOS data folder (about 350 MB, a few minutes depending on your connection). Nothing is installed on the system.',
  'Jetzt einrichten': 'Set up now',
  '2 · KI-Anbieter': '2 · AI provider',
  'Key gespeichert': 'Key saved',
  'API-Key für {provider}': 'API key for {provider}',
  'Wird verschlüsselt gespeichert und nur an das lokale Analyseprogramm übergeben. Key erstellen:':
    'Stored encrypted and only passed to the local analysis program. Create a key:',
  'Jede Analyse kostet beim Anbieter Guthaben (viele Modellaufrufe).':
    'Each analysis uses credit at the provider (many model calls).',
  'Ollama-Adresse': 'Ollama address',
  'Prüfe Ollama …': 'Checking Ollama …',
  'LM Studio-Adresse': 'LM Studio address',
  'Prüfe LM Studio …': 'Checking LM Studio …',
  'LM Studio antwortet nicht. In LM Studio den lokalen Server starten (Bereich „Developer“) und ein Modell laden.':
    'LM Studio is not responding. Start the local server in LM Studio (“Developer” section) and load a model.',
  'LM Studio läuft, {n} Modell(e) verfügbar. Kostenlos und offline, aber deutlich langsamer und schwächer als Cloud-Modelle.':
    'LM Studio is running, {n} model(s) available. Free and offline, but much slower and weaker than cloud models.',
  'LM Studio läuft, aber es ist noch kein Modell geladen.': 'LM Studio is running, but no model is loaded yet.',
  'Ollama antwortet nicht. Installieren von ollama.com, starten und ein Modell herunterladen (z. B. „ollama pull qwen3“).':
    'Ollama is not responding. Install it from ollama.com, start it and pull a model (e.g. “ollama pull qwen3”).',
  'Ollama läuft, {n} Modell(e) verfügbar. Kostenlos und offline, aber deutlich langsamer und schwächer als Cloud-Modelle.':
    'Ollama is running, {n} model(s) available. Free and offline, but much slower and weaker than cloud models.',
  'Ollama läuft, aber es ist noch kein Modell installiert („ollama pull qwen3“).':
    'Ollama is running, but no model is installed yet (“ollama pull qwen3”).',
  'Modell für Entscheidungen': 'Model for decisions',
  'Modell für Datensammlung': 'Model for data gathering',
  '3 · Zusätzliche Daten': '3 · Additional data',
  'FRED API-Key (optional, kostenlos)': 'FRED API key (optional, free)',
  'Makrodaten der US-Notenbank (Zinsen, Inflation, Arbeitsmarkt). Ohne Key fehlen sie nur. Key:':
    'Macro data from the US Federal Reserve (interest rates, inflation, labor market). Without a key it is simply left out. Key:',
  '4 · Analyse': '4 · Analysis',
  Debattenrunden: 'Debate rounds',
  'mehr Runden = gründlicher, aber länger und teurer': 'more rounds = more thorough, but slower and more expensive',
  Fertig: 'Done',

  // Chart
  'Lade {symbol} …': 'Loading {symbol} …',
  'Keine Daten für {symbol}': 'No data for {symbol}',
  'KI-Ziel': 'AI target',
  Stop: 'Stop',
  'Währung der Kurse': 'Price currency',
  'Zu wenige Kerzen für eine Prognose: {n} von mindestens {min}. Eine kürzere Kerzengröße wählen.':
    'Too few candles for a forecast: {n} of at least {min}. Choose a shorter candle size.',
  'Statistische Prognose der nächsten {n} Kerzen mit Chronos-2, lokal berechnet: Median (gestrichelt) mit Fächer aus 50/80/90 %-Bereichen, Werte beim Überfahren, dazu ein Rückblick auf die Treffsicherheit. Keine Anlageberatung.':
    'Statistical forecast of the next {n} candles with Chronos-2, computed locally: median (dashed) with a fan of 50/80/90 % ranges, values on hover, plus a backtest of its accuracy. Not investment advice.',
  'Beim ersten Mal wird das Modell geladen (ca. 480 MB).': 'The first time, the model is downloaded (about 480 MB).',
  'Prognose aus': 'Forecast off',
  'Lade Modell {pct} %': 'Downloading model {pct} %',
  'Rechne …': 'Computing …',
  'Prognose-Anzeige: Linie oder Kerzen, Bereiche, Rückblick – und die umfassende Analyse mit TradingAgents':
    'Forecast display: line or candles, ranges, backtest and the comprehensive analysis with TradingAgents',
  'Prognose-Anzeige einstellen': 'Forecast display settings',
  Zeitraum: 'Time range',
  '{title} ({tf}-Kerzen)': '{title} ({tf} candles)',
  'Vorbörse und Nachbörse (US-Aktien, 10:00–15:30 und 22:00–02:00 deutscher Zeit) als Kerzen zeigen, grau hinterlegt':
    'Show pre-market and after-hours trading (US stocks, 4:00–9:30 and 16:00–20:00 New York time) as candles, shaded gray',
  'Vor-/Nachbörse gibt es nur bei Aktien und Kerzen unter einem Tag':
    'Pre-/after-market is only available for stocks with candles shorter than a day',
  'Vor-/Nachbörse': 'Pre/after market',
  'Punkt {n} von {total} · Esc bricht ab': 'Point {n} of {total} · Esc cancels',

  // Drawing tools
  Auswahl: 'Select',
  'Trendlinie (2 Klicks)': 'Trend line (2 clicks)',
  'Strahl – Trendlinie bis zum Rand verlängert (2 Klicks)': 'Ray – trend line extended to the edge (2 clicks)',
  'Horizontale Linie (1 Klick)': 'Horizontal line (1 click)',
  'Vertikale Linie (1 Klick)': 'Vertical line (1 click)',
  'Parallelkanal (3 Klicks: Linie, dann Abstand)': 'Parallel channel (3 clicks: line, then width)',
  'Rechteck / Zone (2 Klicks)': 'Rectangle / zone (2 clicks)',
  'Fibonacci Retracement (2 Klicks: Hoch → Tief)': 'Fibonacci retracement (2 clicks: high → low)',
  'Elliott-Impuls 0-1-2-3-4-5 (6 Klicks)': 'Elliott impulse 0-1-2-3-4-5 (6 clicks)',
  'Elliott-Korrektur 0-A-B-C (4 Klicks)': 'Elliott correction 0-A-B-C (4 clicks)',
  'Messen – Preis, Prozent und Kerzen (2 Klicks)': 'Measure – price, percent and candles (2 clicks)',
  'Long-Position (1 Klick auf den Einstieg)': 'Long position (1 click on the entry)',
  'Short-Position (1 Klick auf den Einstieg)': 'Short position (1 click on the entry)',
  oder: 'or',
  'Der erste Treffer schaltet den anderen ab': 'The first hit switches the other off',
  Magnet: 'Magnet',
  'Magnet: rastet nah an Hoch, Tief, Eröffnung und Schluss ein · Strg gedrückt: frei setzen':
    'Magnet: snaps near the high, low, open and close · hold Ctrl to place freely',
  Hoch: 'High',
  Tief: 'Low',
  'abgeschaltet – {other} zuerst erreicht': 'switched off: {other} reached first',
  'Ausgewählte Zeichnung löschen (Entf)': 'Delete selected drawing (Del)',
  'Ausgewählte Zeichnung löschen': 'Delete selected drawing',
  'Alle {count} Zeichnungen für {symbol} löschen?': 'Delete all {count} drawings for {symbol}?',
  'Alle Zeichnungen für {symbol} löschen': 'Delete all drawings for {symbol}',
  'Alle Zeichnungen löschen': 'Delete all drawings',
  '{n} Kerzen': '{n} candles',
  'Vollbild (Umschalt+F)': 'Full screen (Shift+F)',
  'Vollbild beenden (Esc)': 'Exit full screen (Esc)',
  '{name} schließen': 'Close {name}',
  'Tab schließen': 'Close tab',
  'Höchstens {max} Charts gleichzeitig': 'At most {max} charts at once',
  'Neuer Chart-Tab': 'New chart tab',

  // Forecast tooltip and settings
  Median: 'Median',
  Eröffnung: 'Open',
  'Hoch / Tief': 'High / Low',
  '50 %-Bereich': '50 % range',
  '80 %-Bereich': '80 % range',
  '90 %-Bereich': '90 % range',
  'Über {price}': 'Above {price}',
  Prognose: 'Forecast',
  'Kerze {n}': 'candle {n}',
  'Für einen Rückblick muss vor dem Prognosezeitraum noch genug Historie liegen.':
    'A backtest needs enough history before the forecast period.',
  'Rückblick: zu wenig Historie': 'Backtest: not enough history',
  'Das Modell hat {runs}× ab früheren Zeitpunkten je {steps} Kerzen prognostiziert (die jüngste davon grau gepunktet im Chart) und wurde mit dem echten Verlauf verglichen.':
    'The model forecast {steps} candles {runs}× from earlier points in time (the latest of these dotted gray in the chart) and was compared with what actually happened.',
  'Ø Abweichung: mittlerer Abstand des Medians zum echten Schlusskurs.':
    'Avg. error: mean distance of the median from the actual close.',
  'Im 80 %-Bereich: Anteil echter Kurse innerhalb des 80 %-Bereichs; gut sind etwa 80 % (im 50 %-Bereich: {in50}, ideal etwa 50 %).':
    'In 80 % range: share of actual prices inside the 80 % range; about 80 % is good (in the 50 % range: {in50}, ideally about 50 %).',
  'Richtung: ob der Median am Ende richtig über oder unter dem Startkurs lag.':
    'Direction: whether the median ended correctly above or below the starting price.',
  'Vergangene Treffsicherheit ist keine Garantie für die Zukunft.': 'Past accuracy is no guarantee for the future.',
  'Rückblick:': 'Backtest:',
  'Ø Abweichung {error} · im 80 %-Bereich {in80} · Richtung {hits}/{runs} richtig':
    'avg. error {error} · in 80 % range {in80} · direction {hits}/{runs} right',
  'wo der Kurs am wahrscheinlichsten liegt': 'where the price is most likely',
  'übliche Schwankung': 'typical swing',
  'auch seltene Ausschläge': 'including rare spikes',
  'Prognose-Anzeige': 'Forecast display',
  Darstellung: 'Style',
  'Linie (Median)': 'Line (median)',
  Kerzen: 'Candles',
  'Je Schritt eine Kerze: Schlusskurs-Median der Prognose, dazu die prognostizierte typische Dochtlänge. Sie zeigt den wahrscheinlichsten Verlauf, keine echten Kursschwankungen.':
    'One candle per step: the forecast median of the close, plus the typical forecast wick length. It shows the most likely path, not real price swings.',
  Unsicherheitsbereiche: 'Uncertainty ranges',
  Zusätzlich: 'Extras',
  Rückblick: 'Backtest',
  'Werte beim Überfahren': 'Values on hover',
  Berechnung: 'Calculation',
  'Prognose-Länge': 'Forecast length',
  Auto: 'Auto',
  'Kerzen in die Zukunft; Auto: bis 64, je nach vorhandener Historie':
    'Candles into the future; Auto: up to 64, depending on the available history',
  Aus: 'Off',
  'Treffsicherheit früherer Prognosen (die jüngste grau im Chart): mehr ist aussagekräftiger, rechnet aber länger':
    'Accuracy of earlier forecasts (the latest gray in the chart): more is more meaningful but takes longer',
  'Automatisch aktualisieren': 'Update automatically',
  'Neu berechnen, sobald eine neue Kerze beginnt': 'Recompute as soon as a new candle begins',
  'Umfassende Analyse mit TradingAgents': 'Comprehensive analysis with TradingAgents',

  // Market hours badge
  Geöffnet: 'Open',
  Vorbörse: 'Pre-market',
  Nachbörse: 'After hours',
  Pause: 'Break',
  Geschlossen: 'Closed',
  Feiertag: 'Holiday',
  'bis {time}': 'until {time}',
  'öffnet {time}': 'opens {time}',
  '{phase} ab {time}': '{phase} from {time}',
  'Kryptobörsen handeln rund um die Uhr.': 'Crypto exchanges trade around the clock.',
  'Handelszeiten der Börse (Zeitzone {zone}), Uhrzeiten in deiner Ortszeit.':
    'Exchange trading hours (time zone {zone}), times shown in your local time.',
  unbekannt: 'unknown',
  'Nächster Wechsel: {time}': 'Next change: {time}',
  'Regelzeiten mit Feiertagen; Sonderhandelstage können abweichen.':
    'Regular hours including holidays; special trading days may differ.',
  '{phase}: {price} ({change} zum regulären Schlusskurs), Stand {time}':
    '{phase}: {price} ({change} vs. regular close), as of {time}',
  'Regulärer Kurs und Veränderung zum Vortag': 'Regular price and change from the previous day',

  // Settings
  Einstellungen: 'Settings',
  Sprache: 'Language',

  // Top bar
  'Symbol oder Name suchen': 'Search symbol or name',
  Krypto: 'Crypto',
  Aktie: 'Stock',
  Indikatoren: 'Indicators',
  'Über KandleOS, Haftung, Datenschutz, Lizenzen': 'About KandleOS, disclaimer, privacy, licenses',
  Minuten: 'Minutes',
  '1 Minute': '1 minute',
  '5 Minuten': '5 minutes',
  '15 Minuten': '15 minutes',
  '30 Minuten': '30 minutes',
  Stunden: 'Hours',
  '1 Stunde': '1 hour',
  '2 Stunden': '2 hours',
  '4 Stunden': '4 hours',
  Tage: 'Days',
  '1 Tag': '1 day',
  '1 Woche': '1 week',
  Monate: 'Months',
  '1 Monat': '1 month',
  '1 Quartal': '1 quarter',
  '1 Halbjahr': '6 months',
  '1 Jahr': '1 year',
  Zeiteinheit: 'Candle size',
  'Alle Kerzengrößen': 'All candle sizes',
  'Yahoo · verzögert': 'Yahoo · delayed',
  'Finnhub · prüfe Key …': 'Finnhub · checking key …',
  'API-Key wird geprüft.': 'Checking the API key.',
  'Finnhub · verbinde …': 'Finnhub · connecting …',
  'Key gültig, Echtzeit-Verbindung wird aufgebaut.': 'Key valid, opening the real-time connection.',
  'Finnhub · live': 'Finnhub · live',
  'Key gültig, Echtzeit-Verbindung aktiv.': 'Key valid, real-time connection active.',
  'Finnhub · Fehler': 'Finnhub · error',
  'Letzter Trade: {time}': 'Last trade: {time}',
  'Noch keine Trades empfangen (Börse evtl. geschlossen).': 'No trades received yet (the exchange may be closed).',
  '{symbol} zur Watchlist hinzufügen': 'Add {symbol} to the watchlist',
  '{symbol} hinzufügen zu': 'Add {symbol} to',
  'Neuer Ordner': 'New folder',
  Periode: 'Period',
  '3-fach EMA': 'Triple EMA',
  Kurz: 'Short',
  Mittel: 'Mid',
  Lang: 'Long',
  StdAbw: 'StdDev',
  'ATR-Periode': 'ATR period',
  Stufen: 'Rows',
  // Candlestick patterns
  Kerzenmuster: 'Candlestick patterns',
  'Kerzenmuster anzeigen': 'Show candlestick patterns',
  'derzeit: {names}': 'now: {names}',
  'derzeit kein Muster': 'no pattern right now',
  'Zeigt bekannte Kerzenmuster (Hammer, Engulfing, Morning Star, Harami, Doji, Three White Soldiers und ihre Gegenstücke) an den letzten 3 fertigen Kerzen. Fahr über das Schild oder tippe es an, um die Erklärung zu sehen. „Im Rückblick richtig“ zählt, wie oft der Kurs bei diesem Wert 5 Kerzen nach dem Muster in die angedeutete Richtung lief, „ohne Muster“ dasselbe nach jedem Rückgang oder Anstieg ohne dieses Muster. Erst der Abstand zeigt, ob das Muster etwas bringt: Kräht der Hahn, scheint in 70 % der Fälle die Sonne – im Sommer aber ohnehin an 70 % der Tage. Auch „bisher besser“ kann Zufall sein, etwa jedes 20. Muster zeigt das rein zufällig.':
    'Shows well-known candlestick patterns (Hammer, Engulfing, Morning Star, Harami, Doji, Three White Soldiers and their counterparts) at the last 3 finished candles. Hover over or tap the label to see the explanation. “Right in the backtest” counts how often the price of this symbol moved the hinted way 5 candles after the pattern, “without pattern” the same after every fall or rise without this pattern. Only the gap between the two shows whether the pattern adds anything: when the rooster crows, the sun shines 70% of the time, but in summer it shines on 70% of days anyway. Even “better so far” can be chance; about one pattern in 20 shows it purely by chance.',
  'Im Rückblick richtig: {x} % · ohne Muster {y} %': 'Right in the backtest: {x}% · without pattern {y}%',
  '1 Fall': '1 case',
  '{n} Fälle': '{n} cases',
  'zu selten für eine Aussage': 'too rare to tell',
  'kein klarer Vorteil': 'no clear edge',
  'bisher besser als ohne Muster': 'better than without the pattern so far',
  'bisher schlechter als ohne Muster': 'worse than without the pattern so far',
  'auf kleinen Kerzen meist Zufall': 'mostly chance on small candles',
  'letzte fertige Kerze': 'last finished candle',
  'vorletzte fertige Kerze': 'second-to-last finished candle',
  'drittletzte fertige Kerze': 'third-to-last finished candle',
  'nach einem Rückgang': 'after a fall',
  'nach einem Anstieg': 'after a rise',
  'Auch: {name}': 'Also: {name}',
  'Kein Kauf- oder Verkaufssignal und keine Prognose.': 'Not a buy or sell signal and not a forecast.',
  'Kleiner Körper oben, langer Docht nach unten. Nach einem Rückgang kann das bedeuten, dass Käufer den Kurs wieder hochgezogen haben.':
    'Small body at the top, long wick below. After a fall this can mean buyers pulled the price back up.',
  'Kleiner Körper unten, langer Docht nach oben. Nach einem Anstieg kann das bedeuten, dass Verkäufer den Kurs wieder gedrückt haben.':
    'Small body at the bottom, long wick above. After a rise this can mean sellers pushed the price back down.',
  'Eine große grüne Kerze umschließt den Körper der roten Kerze davor. Nach einem Rückgang kann das bedeuten, dass Käufer wieder stärker werden.':
    'A big green candle wraps the body of the red candle before it. After a fall this can mean buyers are getting stronger again.',
  'Eine große rote Kerze umschließt den Körper der grünen Kerze davor. Nach einem Anstieg kann das bedeuten, dass Verkäufer wieder stärker werden.':
    'A big red candle wraps the body of the green candle before it. After a rise this can mean sellers are getting stronger again.',
  'Eine große rote Kerze, eine kleine Kerze an ihrem unteren Ende oder tiefer, dann eine grüne bis über die Mitte der ersten. Nach einem Rückgang kann das eine Wende nach oben andeuten.':
    'A big red candle, a small candle at its lower end or below, then a green one closing above the middle of the first. After a fall this can hint at a turn upwards.',
  'Eine große grüne Kerze, eine kleine Kerze an ihrem oberen Ende oder höher, dann eine rote bis unter die Mitte der ersten. Nach einem Anstieg kann das eine Wende nach unten andeuten.':
    'A big green candle, a small candle at its upper end or above, then a red one closing below the middle of the first. After a rise this can hint at a turn downwards.',
  'Eine kleine grüne Kerze liegt ganz im Körper der großen roten davor. Nach einem Rückgang kann das bedeuten, dass der Druck nachlässt.':
    'A small green candle sits inside the body of the big red one before it. After a fall this can mean the pressure is easing.',
  'Eine kleine rote Kerze liegt ganz im Körper der großen grünen davor. Nach einem Anstieg kann das bedeuten, dass der Schwung nachlässt.':
    'A small red candle sits inside the body of the big green one before it. After a rise this can mean the momentum is fading.',
  'Eröffnung und Schluss fast gleich, und die Kerze ist mindestens so lang wie die letzten: Käufer und Verkäufer haben gekämpft, keiner hat gewonnen. Nach einer klaren Bewegung kann das eine Pause oder Wende andeuten.':
    'Open and close almost equal on a candle at least as long as the recent ones: buyers and sellers fought and neither won. After a clear move this can hint at a pause or a turn.',
  'Drei kräftige grüne Kerzen, jede schließt höher. Nach einem Rückgang kann das bedeuten, dass Käufer übernehmen.':
    'Three strong green candles, each closing higher. After a fall this can mean buyers are taking over.',
  'Drei kräftige rote Kerzen, jede schließt tiefer. Nach einem Anstieg kann das bedeuten, dass Verkäufer übernehmen.':
    'Three strong red candles, each closing lower. After a rise this can mean sellers are taking over.',
  Setups: 'Setups',
  'Im Chart': 'On the chart',
  'Unter dem Chart': 'Below the chart',
  'Volatilitäts-Ausbruch': 'Volatility breakout',
  Ausbruch: 'Breakout',
  'Volume Profile: kein Volumen': 'Volume Profile: no volume',
  'Schätzung aus Kerzen': 'estimated from candles',
  'Anchored VWAP (1 Klick auf die Anker-Kerze)': 'Anchored VWAP (1 click on the anchor candle)',
  'AVWAP: Anker vor den geladenen Kerzen': 'AVWAP: anchor before the loaded candles',
  'AVWAP: kein Volumen': 'AVWAP: no volume',
  'AVWAP: Anker nach der letzten Kerze': 'AVWAP: anchor after the last candle',
  'Werden die Bollinger-Bänder ungewöhnlich eng (blau hinterlegt), folgt oft eine starke Bewegung. Die Richtung zeigt der Supertrend, die Stärke ein ADX über 25. Die ATR hilft, den Abstand für einen Stop zu wählen.':
    'When the Bollinger Bands get unusually tight (blue background), a strong move often follows. The Supertrend shows the direction, an ADX above 25 the strength. The ATR helps to choose the distance for a stop.',
  Faktor: 'Factor',
  Stochastik: 'Stochastic',

  // Watchlist
  Ordner: 'Folder',
  'Noch keine Ordner – oben „Ordner“ klicken.': 'No folders yet – click “Folder” above.',
  Ordnername: 'Folder name',
  'Doppelklick zum Umbenennen': 'Double-click to rename',
  'Symbol hinzufügen': 'Add symbol',
  'Symbol zu {name} hinzufügen': 'Add symbol to {name}',
  'Ordner „{name}“ mit {count} Symbolen löschen?': 'Delete folder “{name}” with {count} symbols?',
  '„{name}“ aus der Watchlist löschen?': 'Remove “{name}” from the watchlist?',
  'Tab „{name}“ schließen? Seine Zeichnungen ({count}) gehen verloren.': 'Close tab “{name}”? Its drawings ({count}) will be lost.',
  'Tab „{name}“ schließen?': 'Close tab “{name}”?',
  'Dabei werden {count} Linien-Alarme gelöscht.': 'This deletes {count} line alarms.',
  'Ordner löschen': 'Delete folder',
  '{name} löschen': 'Delete {name}',
  'Name oder Symbol': 'Name or symbol',
  'Leer – „+“ oder Symbol hierher ziehen': 'Empty – click “+” or drag a symbol here',
  'Ziehen zum Sortieren oder in einen anderen Ordner · Rechtsklick für weitere Aktionen': 'Drag to reorder or into another folder · right-click for more actions',
  'Ziehen in einen anderen Ordner · Rechtsklick für weitere Aktionen': 'Drag into another folder · right-click for more actions',
  'Leer – Werte über die Suche oben hinzufügen': 'Empty – add symbols with the search above',
  'Aktionen für {symbol}': 'Actions for {symbol}',
  'Öffnen': 'Open',
  'In neuem Tab öffnen': 'Open in new tab',
  'Infos zum Wert': 'Company info',
  'Aus Watchlist löschen': 'Remove from watchlist',
  'Verschieben nach …': 'Move to …',
  'Kein anderer Ordner': 'No other folder',
  'Angeheftet': 'Pinned',
  'Oben anheften': 'Pin to top',
  'Nicht mehr anheften': 'Unpin',
  '{symbol} oben anheften': 'Pin {symbol} to top',
  '{symbol} nicht mehr anheften': 'Unpin {symbol}',
  'Rechtsklick für weitere Aktionen': 'Right-click for more actions',
  'Listenansicht': 'List view',
  'Ordneransicht': 'Folder view',
  'Zurück zu den Ordnern': 'Back to folders',
  '{name} öffnen': 'Open {name}',
  'Anzeigename für {symbol}': 'Display name for {symbol}',
  '{symbol} – Doppelklick zum Umbenennen': '{symbol} – double-click to rename',
  '{symbol} umbenennen': 'Rename {symbol}',
  '{symbol} aus {name} entfernen': 'Remove {symbol} from {name}',
  Umbenennen: 'Rename',
  '{name} umbenennen': 'Rename {name}',
  '{name} aufklappen': 'Expand {name}',
  '{name} zuklappen': 'Collapse {name}',

  // Time ranges
  '1T': '1D',
  '5T': '5D',
  '1M': '1M',
  '3M': '3M',
  '6M': '6M',
  YTD: 'YTD',
  '1J': '1Y',
  '5J': '5Y',
  Max: 'Max',
  '5 Tage': '5 days',
  '3 Monate': '3 months',
  '6 Monate': '6 months',
  'Seit Jahresbeginn': 'Year to date',
  '12 Monate': '12 months',
  '5 Jahre': '5 years',
  'Gesamte Historie': 'All history',

  // Comprehensive analysis: providers, analysts and stages
  'Ollama (lokal)': 'Ollama (local)',
  'LM Studio (lokal)': 'LM Studio (local)',
  'Markt & Technik': 'Market & technicals',
  Fundamentaldaten: 'Fundamentals',
  'Analysten sammeln Daten': 'Analysts gather data',
  'Bull- und Bear-Debatte': 'Bull and bear debate',
  'Research-Manager entscheidet': 'Research manager decides',
  'Trader plant den Trade': 'Trader plans the trade',
  'Risiko-Debatte': 'Risk debate',
  'Portfolio-Manager urteilt': 'Portfolio manager rules',

  // Names of commodities and indices
  Silber: 'Silver',
  Platin: 'Platinum',
  Kupfer: 'Copper',
  'Rohöl WTI': 'Crude oil WTI',
  'Rohöl Brent': 'Crude oil Brent',
  Erdgas: 'Natural gas',
  'Uran (U3O8)': 'Uranium (U3O8)',
  Weizen: 'Wheat',
  Mais: 'Corn',
  'VIX (Volatilität)': 'VIX (volatility)',

  // Stock data sources: Alpaca, Yahoo, crypto only
  'Kein Alpaca-Key hinterlegt. In den Einstellungen eintragen.': 'No Alpaca key saved. Enter one in the settings.',
  'Alpaca: API-Key ungültig': 'Alpaca: invalid API key',
  'Alpaca: Anfragelimit erreicht, gleich erneut versuchen': 'Alpaca: rate limit reached, try again shortly',
  'Alpaca nicht erreichbar': 'Alpaca unreachable',
  '{symbol} gibt es bei Alpaca nicht: Alpaca liefert nur US-Aktien und ETFs. Indizes, Rohstoffe und ausländische Börsen lassen sich in den Einstellungen über Yahoo Finance ergänzen.':
    '{symbol} is not available on Alpaca: Alpaca only serves US stocks and ETFs. Indices, commodities and foreign exchanges can be added via Yahoo Finance in the settings.',
  'Indizes, Rohstoffe und Börsen außerhalb der USA über Yahoo Finance (nur für private Zwecke).':
    'Indices, commodities and exchanges outside the US via Yahoo Finance (for private use only).',
  'Aktienkurse sind ausgeschaltet. In den Einstellungen eine Datenquelle für Aktien wählen.':
    'Stock prices are switched off. Choose a data source for stocks in the settings.',
  'KandleOS erhebt keine Nutzungsdaten und sendet nichts an den Hersteller (keine Telemetrie). Watchlist, Zeichnungen und Einstellungen bleiben auf diesem Rechner, API-Keys werden verschlüsselt gespeichert (unter Linux nur mit gnome-keyring oder KWallet, sonst nur für deinen Benutzer lesbar). Zum Laden der Kurse verbindet sich die App direkt mit diesen Anbietern, die dabei technisch bedingt deine IP-Adresse erhalten; es gelten deren Datenschutzbestimmungen, die Server stehen teils in den USA:':
    'KandleOS collects no usage data and sends nothing to its maker (no telemetry). Watchlist, drawings and settings stay on this computer; API keys are stored encrypted (on Linux only with gnome-keyring or KWallet, otherwise readable by your user only). To load prices, the app connects directly to these providers, which necessarily receive your IP address; their privacy policies apply, and some servers are in the USA:',
  'Alpaca – Aktienkurse, Symbolsuche und Namen, nur mit eigenem API-Key':
    'Alpaca – stock prices, symbol search and names, only with your own API key',
  'Datenquelle für Aktien': 'Data source for stocks',
  'Finnhub API-Key (optional)': 'Finnhub API key (optional)',
  'Keys gespeichert': 'Keys saved',
  'API-Key-ID (neu eingeben zum Ersetzen)': 'API key ID (enter a new one to replace it)',
  'API-Key-ID': 'API key ID',
  'Secret Key': 'Secret key',
  'Ich nutze Yahoo Finance nur für private Zwecke. Es gelten Yahoos Nutzungsbedingungen; KandleOS steht in keiner Verbindung zu Yahoo.':
    'I use Yahoo Finance for private purposes only. Yahoo’s terms of service apply; KandleOS is not affiliated with Yahoo.',
  'Yahoos Nutzungsbedingungen': 'Yahoo’s terms of service',
  'Nur Krypto': 'Crypto only',
  'Alpaca · IEX': 'Alpaca · IEX',
  'Aktienkurse über Alpaca: Echtzeit von der Börse IEX, alle 5 s. Klicken für die Einstellungen.':
    'Stock prices via Alpaca: real time from the IEX exchange, every 5 s. Click for the settings.',
  'Aktienkurse alle 15 s über Yahoo Finance (nur für private Zwecke). Klicken für die Einstellungen.':
    'Stock prices every 15 s via Yahoo Finance (for private use only). Click for the settings.',
  'Keine Datenquelle für Aktien gewählt. Klicken für die Einstellungen.': 'No data source for stocks chosen. Click for the settings.',
  'Aktienkurse kommen ersatzweise über die gewählte Datenquelle.': 'Stock prices come from the chosen data source instead.',
  'Kurse': 'Prices',
  'Aktien, Indizes und Rohstoffe weltweit kommen von Yahoo Finance (je nach Börse meist 15 Minuten verzögert), Kryptokurse live von Binance – ohne Anmeldung.': 'Stocks, indices and commodities worldwide come from Yahoo Finance (usually delayed by 15 minutes, depending on the exchange), crypto prices live from Binance. You do not need to sign up.',
  'Echtzeit-Kurse für US-Aktien: Alpaca (offizielle Schnittstelle) oder Finnhub kannst du jederzeit in den Einstellungen eintragen.': 'Real-time prices for US stocks: you can add Alpaca (official interface) or Finnhub in the settings at any time.',
  'Ohne Aktien starten (nur Krypto)': 'Start without stocks (crypto only)',
  'Deine Aktienquelle ist Alpaca. Ändern kannst du sie jederzeit in den Einstellungen.': 'Your stock source is Alpaca. You can change it in the settings at any time.',
  'Bitte zuerst auswählen, welche Kurse du sehen möchtest.': 'Please choose first which prices you want to see.',
  'KandleOS ist ein Werkzeug zur Chartanalyse. Prognosen und Analysen sind keine Anlageberatung und keine Kauf- oder Verkaufsempfehlung. Alle Kurse ohne Gewähr; die Nutzung erfolgt auf eigenes Risiko.':
    'KandleOS is a tool for chart analysis. Forecasts and analyses are not investment advice or a recommendation to buy or sell. All prices without guarantee; use at your own risk.',
  'Mehr zu Haftung, Datenschutz und Lizenzen': 'More on disclaimer, privacy and licenses',
  'Verstanden, los geht’s': 'Got it, let’s go',
  'Startfenster erneut zeigen': 'Show the start window again',
  'Aktien über Alpaca':
    'Stocks via Alpaca',
  'empfohlen für US-Werte':
    'recommended for US markets',
  'Nur US-Aktien und ETFs, in Echtzeit von der Börse IEX. Offizielle Schnittstelle; ein kostenloses Alpaca-Konto ist nötig.':
    'US stocks and ETFs only, in real time from the IEX exchange. Official interface; a free Alpaca account is required.',
  'Auch Indizes, Rohstoffe und Aktien außerhalb der USA (z. B. DAX) über Yahoo Finance ergänzen. Ich nutze Yahoo Finance nur für private Zwecke; es gelten Yahoos Nutzungsbedingungen.':
    'Also add indices, commodities and stocks outside the US (e.g. DAX) via Yahoo Finance. I use Yahoo Finance for private purposes only; Yahoo’s terms of service apply.',
  'Keys entfernen':
    'Remove keys',
  'Kostenlos registrieren und unter „API Keys“ ein Key-Paar erstellen; ein Testkonto (Paper Trading) ohne Geld genügt:':
    'Sign up for free and create a key pair under “API Keys”; a test account (paper trading) without money is enough:',
  'Aktien über Yahoo Finance':
    'Stocks via Yahoo Finance',
  'Aktien, Indizes und Rohstoffe weltweit, sofort ohne Anmeldung. KandleOS fragt die Kurse alle 15 Sekunden bei Yahoo ab; je nach Börse sind sie verzögert (meist 15 Minuten).':
    'Stocks, indices and commodities worldwide, right away without sign-up. KandleOS polls prices from Yahoo every 15 seconds; depending on the exchange they are delayed (usually 15 minutes).',
  'Bitte beide Alpaca-Keys eintragen.':
    'Please enter both Alpaca keys.',
  'Beide Alpaca-Keys eintragen oder eine andere Quelle wählen.':
    'Enter both Alpaca keys or choose another source.',
  'Bitte bestätigen, dass du Yahoo Finance nur privat nutzt.':
    'Please confirm that you use Yahoo Finance for private purposes only.',
  'Mit Key laufen US-Aktien in Echtzeit mit, auch vor- und nachbörslich. Ohne Key werden die Kurse alle 5 s (Alpaca) oder 15 s (Yahoo) abgefragt. Für andere Börsen, Indizes und Krypto ändert sich nichts. Kostenloser Key:':
    'With a key, US stocks update in real time, including pre- and after-market. Without a key, prices are polled every 5 s (Alpaca) or 15 s (Yahoo). Nothing changes for other exchanges, indices and crypto. Free key:',
  'Der Key wird verschlüsselt auf diesem Rechner gespeichert (unter Linux nur mit gnome-keyring oder KWallet). Für einen anderen Rechner unten bei „Daten sichern“ mitexportieren oder dort neu eintragen.':
    'The key is stored encrypted on this computer (on Linux only with gnome-keyring or KWallet). For another computer, include it under “Back up data” below or enter it there again.',
  'Der Finnhub-Key darf nur Buchstaben und Ziffern enthalten.':
    'The Finnhub key may only contain letters and digits.',
  'Die Keys werden verschlüsselt auf diesem Rechner gespeichert (unter Linux nur mit gnome-keyring oder KWallet).':
    'The keys are stored encrypted on this computer (on Linux only with gnome-keyring or KWallet).',
  'Kryptokurse von Binance, ohne Anmeldung. Aktien lassen sich jederzeit dazunehmen.':
    'Crypto prices from Binance, no sign-up. Stocks can be added at any time.',
  'Yahoo Finance – Aktienkurse, Symbolsuche, Namen und Unternehmensinfos, nur wenn als Datenquelle gewählt (Nutzung nur für private Zwecke)':
    'Yahoo Finance – stock prices, symbol search, names and company info, only if chosen as the data source (for private use only)',
  'Finnhub – Echtzeit-Aktienkurse, Unternehmensinfos, Insider-Geschäfte, Meldungen (8-K) und Firmen-News, nur wenn ein eigener API-Key eingetragen ist':
    'Finnhub – real-time stock prices, company info, insider deals, filings (8-K) and company news, only if you enter your own API key',
  'BaFin – Insider-Geschäfte (Directors’ Dealings) deutscher Werte; bei eingeschalteten Events wird beim Öffnen eines deutschen Werts seine ISIN gesendet. Quelle: © Bundesanstalt für Finanzdienstleistungsaufsicht / www.bafin.de':
    'BaFin – insider deals (directors’ dealings) of German stocks; with events switched on, opening a German stock sends its ISIN. Source: © Bundesanstalt für Finanzdienstleistungsaufsicht / www.bafin.de',
  'Infos gibt es nur für Aktien.':
    'Info is only available for stocks.',
  'Finnhub hat keine Infos zu {symbol}.':
    'Finnhub has no info on {symbol}.',
  'Für Infos einen Finnhub-Key eintragen oder Yahoo Finance einschalten (Einstellungen).':
    'For info, enter a Finnhub key or switch on Yahoo Finance (settings).',
  'Yahoo hat keine Infos zu {symbol}.':
    'Yahoo has no info on {symbol}.',
  'Infos zum Unternehmen':
    'Company info',
  'Marktkapitalisierung':
    'Market cap',
  'Branche':
    'Sector',
  'Land':
    'Country',
  'Börse':
    'Exchange',
  'Mitarbeiter':
    'Employees',
  'KGV':
    'P/E ratio',
  'Dividendenrendite':
    'Dividend yield',
  'Beta':
    'Beta',
  '52-Wochen-Spanne':
    '52-week range',
  'Börsengang':
    'IPO',
  'Lade Infos …':
    'Loading info …',
  'Website':
    'Website',
  'Beschreibung (auf Englisch)':
    'Description',
  'Quelle: {source}':
    'Source: {source}',
  'nur für private Zwecke':
    'for private use only',
  'Das Passwort muss mindestens {n} Zeichen haben.':
    'The password must have at least {n} characters.',
  'Falsches Passwort':
    'Wrong password',
  'Keine gültige KandleOS-Sicherung':
    'Not a valid KandleOS backup',
  'Daten exportieren':
    'Export data',
  'Daten importieren':
    'Import data',
  'Keine Sicherung ausgewählt':
    'No backup selected',
  'Daten sichern':
    'Back up data',
  'Watchlist, Zeichnungen, Chart-Stände, Alarme, Indikatoren, Chart-Tabs, Einstellungen, gespeicherte Analysen und das Prognose-Archiv als Datei sichern, z. B. für einen neuen Rechner.':
    'Save the watchlist, drawings, saved charts, alarms, indicators, chart tabs, settings, saved analyses and the forecast archive to a file, e.g. for a new computer.',
  'API-Keys mitexportieren (mit Passwort verschlüsselt)':
    'Include API keys (encrypted with a password)',
  'Passwort (mind. 8 Zeichen)':
    'Password (at least 8 characters)',
  'Passwort wiederholen':
    'Repeat password',
  'Die Passwörter stimmen nicht überein.':
    'The passwords do not match.',
  'Exportieren …':
    'Export …',
  'Importieren …':
    'Import …',
  'Importieren':
    'Import',
  'Gespeichert: {path}':
    'Saved: {path}',
  'Die Sicherung stammt von einer neueren KandleOS-Version.':
    'The backup comes from a newer version of KandleOS.',
  'Sicherung vom {date} (KandleOS {version}): {symbols} Werte in der Watchlist, {analyses} gespeicherte Analysen.':
    'Backup from {date} (KandleOS {version}): {symbols} symbols in the watchlist, {analyses} saved analyses.',
  'Enthält verschlüsselte API-Keys. Passwort eingeben, um sie zu übernehmen, oder leer lassen.':
    'Contains encrypted API keys. Enter the password to import them, or leave it empty.',
  'Passwort für die API-Keys':
    'Password for the API keys',
  'Ersetzt Watchlist, Zeichnungen, Chart-Stände, Alarme, Einstellungen und das Prognose-Archiv auf diesem Rechner; gespeicherte Analysen kommen dazu. KandleOS lädt danach neu.':
    'Replaces the watchlist, drawings, saved charts, alarms, settings and forecast archive on this computer; saved analyses are added. KandleOS then reloads.',
  'Bereiche anpassen':
    'Adjust ranges',
  'Bereiche so breit machen, wie sie im Rückblick hätten sein müssen; der Median bleibt gleich. Mit 30 Rückblicken am verlässlichsten.':
    'Make the ranges as wide as they would have needed to be in the backtests; the median stays the same. Most reliable with 30 backtests.',
  'Braucht den Rückblick (10 oder 30).':
    'Needs the backtest (10 or 30).',
  'Bereiche ×{f} angepasst':
    'ranges adjusted ×{f}',
  'Bereiche angepasst: Die Unsicherheitsbereiche sind um den Faktor {f} gestreckt (über 1) oder gestaucht (unter 1), damit im Rückblick 80 % der echten Kurse im 80 %-Bereich lagen. Die Werte oben gelten für das Modell ohne Anpassung.':
    'Ranges adjusted: the uncertainty ranges are stretched (above 1) or shrunk (below 1) by the factor {f}, so that in the backtests 80 % of the real closes lay in the 80 % range. The values above are for the model without adjustment.',
  'Fibonacci-Erweiterung (3 Klicks: Start, Ende der Bewegung, Rücksetzer)':
    'Fibonacci extension (3 clicks: start, end of the move, pullback)',
  'Fibonacci-Fächer (2 Klicks: Start → Ende der Bewegung)':
    'Fibonacci fan (2 clicks: start → end of the move)',
  'Fibonacci-Zeitzonen (2 Klicks: Start und Länge einer Einheit)':
    'Fibonacci time zones (2 clicks: start and length of one unit)',
  'Elliott-Dreieck 0-A-B-C-D-E (6 Klicks)':
    'Elliott triangle 0-A-B-C-D-E (6 clicks)',
  'Elliott-Kombination 0-W-X-Y (4 Klicks)':
    'Elliott combination 0-W-X-Y (4 clicks)',
  'Elliott-Dreifachkombination 0-W-X-Y-X-Z (6 Klicks)':
    'Elliott triple combination 0-W-X-Y-X-Z (6 clicks)',
  'Sinuswelle (2 Klicks: Tief → nächstes Hoch oder umgekehrt)':
    'Sine wave (2 clicks: trough → next peak or the reverse)',
  'Aufklappen':
    'Expand',
  'Zuklappen':
    'Collapse',
  'Alle Ordner aufklappen':
    'Expand all folders',
  'Alle Ordner zuklappen':
    'Collapse all folders',
  'Text (1 Klick, dann tippen · Doppelklick bearbeitet)':
    'Text (1 click, then type · double-click edits)',
  'Text eingeben':
    'Enter text',
  'Gegenüber „unverändert“: Rückblick mit festem Kurs, also der einfachsten Schätzung, dass der Kurs ab dem früheren Zeitpunkt gleich bleibt. Orange: Diese Schätzung lag näher, die KI-Prognose hat bei diesem Chart also womöglich nichts gebracht.':
    'Compared with “unchanged”: a backtest with a fixed price, i.e. the simplest guess that the price stays the same from the earlier point on. Orange: this guess was closer, so the AI forecast may not have helped for this chart.',
  '{p} genauer als „unverändert“':
    '{p} more accurate than “unchanged”',
  '{p} ungenauer als „unverändert“':
    '{p} less accurate than “unchanged”',
  'Begriffe und Einstellungen erklärt':
    'Terms and settings explained',
  'KI-Prognose: Begriffe und Einstellungen':
    'AI forecast: terms and settings',
  'Die mittlere Prognose: Laut Modell liegt der Kurs je zur Hälfte darüber oder darunter. Im Chart die gestrichelte Linie.':
    'The middle forecast: according to the model, the price is equally likely to end up above or below it. The dashed line in the chart.',
  'Zeigt den Median als Kerzen mit der prognostizierten typischen Dochtlänge. Das ist der wahrscheinlichste Verlauf, keine echten Kursschwankungen.':
    'Shows the median as candles with the forecast typical wick length. This is the most likely path, not real price swings.',
  '50 / 80 / 90 %-Bereich':
    '50 / 80 / 90 % range',
  'Mit dieser Wahrscheinlichkeit liegt der Kurs laut Modell im jeweiligen Bereich. Je weiter in der Zukunft, desto breiter der Fächer.':
    'According to the model, the price lies within the range with this probability. The further into the future, the wider the fan.',
  'Kasten mit Median, Bereichen und der Wahrscheinlichkeit, dass der Kurs über dem aktuellen Kurs liegt.':
    'Box with the median, the ranges and the probability that the price ends up above the current price.',
  'Wie viele Kerzen in die Zukunft prognostiziert werden. Je weiter, desto unsicherer. Auto nimmt bis zu 64, je nach vorhandener Historie.':
    'How many candles into the future are forecast. The further, the less certain. Auto uses up to 64, depending on the available history.',
  'Das Modell prognostiziert ab bis zu 30 früheren Zeitpunkten, jeder mit mindestens 512 Kerzen Vorgeschichte, und wird mit dem echten Verlauf verglichen; dafür lädt die App bei Bedarf ältere Kerzen nach. Die Prognose erscheint sofort, der Rückblick ein paar Sekunden später. Die jüngste dieser Prognosen ist grau gepunktet im Chart. Mit 3 Rückblicken schwanken die Werte allein durch Zufall um rund ±24 Prozentpunkte, mit 30 um rund ±5.':
    'The model forecasts from up to 30 earlier points in time, each with at least 512 candles of history, and is compared with what really happened; for that the app loads older candles when needed. The forecast appears right away, the backtest a few seconds later. The most recent of these forecasts is dotted gray in the chart. With 3 backtests the figures swing by about ±24 percentage points by chance alone, with 30 by about ±5.',
  'Streckt oder staucht die Bereiche so, dass im Rückblick 80 % der echten Kurse im 80 %-Bereich lagen. Der Median bleibt gleich.':
    'Widens or narrows the ranges so that in the backtest 80 % of the real prices lay within the 80 % range. The median stays the same.',
  'Rechnet die Prognose neu, sobald eine neue Kerze beginnt. Der Rückblick von vorher bleibt dabei stehen.':
    'Recalculates the forecast as soon as a new candle starts. The earlier backtest stays in place.',
  'Werte im Rückblick':
    'Backtest values',
  'Ø Abweichung':
    'Avg. error',
  'Mittlerer Abstand des Medians zum echten Schlusskurs, in Prozent des Kurses.':
    'Average distance of the median from the real close, as a percentage of the price.',
  'Im 80 %-Bereich':
    'In 80 % range',
  'Anteil der echten Kurse innerhalb des 80 %-Bereichs. Gut sind etwa 80 %; deutlich weniger heißt, die Bereiche sind zu schmal, deutlich mehr, sie sind zu breit.':
    'Share of real prices within the 80 % range. About 80 % is good; clearly less means the ranges are too narrow, clearly more that they are too wide.',
  'Richtung':
    'Direction',
  'Wie oft der Median am Ende richtig über oder unter dem Startkurs lag. Etwa die Hälfte entspricht dem Zufall.':
    'How often the median correctly ended above or below the start price. About half is what chance would give.',
  'Gegenüber „unverändert“':
    'Compared with “unchanged”',
  'Rückblick mit festem Kurs: Ab einem früheren Zeitpunkt wird die KI-Prognose mit der einfachsten Schätzung verglichen, dass der Kurs gleich bleibt. Beispiel: Stand der Kurs damals bei 100 €, lautet die einfache Schätzung für jede folgende Kerze 100 €. Orange: Die einfache Schätzung lag näher am echten Verlauf, die KI-Prognose hat bei diesem Chart also womöglich nichts gebracht. Ohne Farbe: Die KI lag näher, das macht sie aber noch nicht verlässlich.':
    'Backtest with a fixed price: from an earlier point in time, the AI forecast is compared with the simplest guess, that the price stays the same. Example: if the price was 100 back then, the simple guess for every following candle is 100. Orange: the simple guess was closer to what really happened, so the AI forecast may not have helped for this chart. No color: the AI was closer, but that alone does not make it reliable.',
  'Bereiche ×… angepasst':
    'Ranges adjusted ×…',
  'Faktor, um den die Bereiche gestreckt (über 1) oder gestaucht (unter 1) wurden. Die übrigen Rückblick-Werte gelten für das Modell ohne Anpassung.':
    'Factor by which the ranges were widened (above 1) or narrowed (below 1). The other backtest values apply to the model without adjustment.',
  'Grenzen':
    'Limits',
  'Was das Modell weiß':
    'What the model knows',
  'Chronos-2 kennt nur den Kursverlauf, keine Nachrichten, Zahlen oder Stimmung. Bei Kursen schlägt es die Annahme „unverändert“ oft nur knapp oder gar nicht, besonders bei Krypto. Vergangene Treffsicherheit ist keine Garantie, und die Prognose ist keine Anlageberatung.':
    'Chronos-2 only knows the price history, not news, figures or sentiment. With prices it often beats the assumption “unchanged” only narrowly or not at all, especially for crypto. Past accuracy is no guarantee, and the forecast is not investment advice.',
  'Fazit: eher steigend':
    'Summary: leaning up',
  'Fazit: eher fallend':
    'Summary: leaning down',
  'Fazit: keine klare Richtung':
    'Summary: no clear direction',
  'In {n} Kerzen (bis {date}) liegt der Kurs laut KI mit 80 % Wahrscheinlichkeit zwischen {lo} und {hi} ({from} bis {to}).':
    'In {n} candles (by {date}) the AI puts the price between {lo} and {hi} ({from} to {to}) with 80 % probability.',
  'Wahrscheinlichkeit für einen höheren Kurs: {p}':
    'Probability of a higher price: {p}',
  'Im Rückblick war „Kurs bleibt gleich“ genauer. Diese Prognose mit Vorsicht betrachten.':
    'In the backtest, “price stays the same” was more accurate. Treat this forecast with caution.',
  'Fazit':
    'Summary',
  'Die Prognose in Worten, neben dem Knopf: Richtung, Spanne des 80 %-Bereichs am Ende und Wahrscheinlichkeit für einen höheren Kurs. „Eher steigend“ über 60 %, „eher fallend“ unter 40 %, dazwischen „keine klare Richtung“. Ein Klick auf die Überschrift klappt die Karte auf.':
    'The forecast in words, next to the button: direction, the 80 % range at the end and the probability of a higher price. “Leaning up” above 60 %, “leaning down” below 40 %, in between “no clear direction”. Clicking the headline opens the card.',
  'Was bedeutet das?': 'What does this mean?',
  'Chart-Stände': 'Saved charts',
  'Charts': 'Charts',
  'Ungespeicherte Änderungen': 'Unsaved changes',
  'überschreibt „{name}“': 'overwrites “{name}”',
  'Speichern unter …': 'Save as …',
  '„{name}“ für {symbol} überschreiben?': 'Overwrite “{name}” for {symbol}?',
  'Chart-Stand speichern': 'Save chart',
  'Name': 'Name',
  'Gespeichert wird': 'What gets saved',
  'Kerzengröße {tf}': 'Candle size {tf}',
  '{count} Zeichnungen': '{count} drawings',
  'Keine Zeichnungen': 'No drawings',
  'Ungespeicherte Änderungen an „{name}“ verwerfen?': 'Discard unsaved changes to “{name}”?',
  'Alle {max} Tabs sind belegt. Die Zeichnungen im aktuellen Tab werden durch „{name}“ ersetzt. Fortfahren?': 'All {max} tabs are in use. The drawings in the current tab will be replaced by “{name}”. Continue?',
  'Noch keine Chart-Stände – „Speichern unter …“ legt den ersten an.': 'No saved charts yet – “Save as …” creates the first one.',
  'Suchen (Name oder Wert) …': 'Search (name or symbol) …',
  'Keine Treffer': 'No matches',
  '{name} · aktueller Wert': '{name} · current symbol',
  '{name} laden': 'Load {name}',
  '{tf} · {count} Zeichnungen · {date}': '{tf} · {count} drawings · {date}',
  'Chart-Stand „{name}“ löschen?': 'Delete saved chart “{name}”?',
  'Löschen': 'Delete',
  'Gespeichert {date}': 'Saved {date}',
  'Ungespeicherte Änderungen im Tab': 'Unsaved changes in the tab',
  'Für {symbol} gibt es schon einen Chart-Stand „{name}“.': 'There is already a saved chart “{name}” for {symbol}.',
  'Farbe': 'Color',
  'Standard': 'Default',
  'Weiß': 'White',
  'Rot': 'Red',
  'Orange': 'Orange',
  'Gelb': 'Yellow',
  'Grün': 'Green',
  'Blau': 'Blue',
  'Violett': 'Purple',
  'Textgröße': 'Text size',
  'Neue Version auf GitHub herunterladen': 'Download the new version from GitHub',
  'Update': 'Update',
  'Updates': 'Updates',
  'Einmal täglich bei GitHub nachsehen, ob es eine neue Version gibt. GitHub sieht dabei deine IP-Adresse; heruntergeladen oder installiert wird nichts automatisch.': 'Check GitHub once a day for a new version. GitHub sees your IP address; nothing is downloaded or installed automatically.',
  'Nach Updates suchen': 'Check for updates',
  'Frage GitHub …': 'Asking GitHub …',
  'GitHub war nicht erreichbar.': 'Could not reach GitHub.',
  'Version {v} ist verfügbar:': 'Version {v} is available:',
  'herunterladen': 'download',
  'Du hast die neueste Version.': 'You have the latest version.',
  'GitHub – Suche nach neuen Versionen, nur wenn in den Einstellungen eingeschaltet (1× täglich) oder per Klick auf „Nach Updates suchen“': 'GitHub – checking for new versions, only when turned on in the settings (once a day) or when you click “Check for updates”',
  'Installiert: {v}': 'Installed: {v}',
  'Ungültiger Zeitpunkt': 'Invalid time',
  'Lade ältere Kerzen …': 'Loading older candles …',
  'Keine älteren Daten': 'No older data',
  'Grenze von 10.000 Kerzen erreicht': 'Limit of 10,000 candles reached',
  'Ältere Kerzen konnten nicht geladen werden': 'Could not load older candles',
  'Zeichnungen seit dem Speichern gehen verloren. „{name}“ wieder laden?': 'Drawings made since saving will be lost. Load “{name}” again?',
  'Chance': 'Chance',
  'Schluss': 'Close',
  'prüfe {n} frühere Prognosen …': 'checking {n} earlier forecasts …',
  'lade Historie für den Rückblick …': 'loading history for the backtest …',
  'Bereiche werden angepasst …': 'adjusting ranges …',
  'Prognosen archivieren': 'Archive forecasts',
  'Speichert jede Prognose lokal und vergleicht sie später mit dem echten Kurs.': 'Keeps every forecast on this computer and later compares it with the real price.',
  'Jede angezeigte Prognose wird lokal gespeichert (höchstens eine je Kerze) und nach Ablauf ihres Zeitraums mit dem echten Kurs verglichen. So entsteht eine Bilanz aus echten Prognosen statt aus nachgerechneten.': 'Every forecast shown is stored on this computer (at most one per candle) and compared with the real price once its period is over. This builds a record from real forecasts instead of recomputed ones.',
  'Anpassung geprüft': 'Adjustment checked',
  'Prüfung der Anpassung: Der Faktor wird nur aus der älteren Hälfte der Rückblicke berechnet und an der jüngeren Hälfte getestet. Erst ab 10 Rückblicken.': 'Check of the adjustment: the factor is computed from the older half of the backtests only and tested on the newer half. From 10 backtests on.',
  'Stimmt „Chance ↑“?': 'Does “Chance ↑” hold?',
  'Sagte die KI zum Beispiel 70 % Chance auf einen höheren Kurs, sollte der Kurs in etwa 70 % solcher Fälle auch gestiegen sein. Unter 5 Fällen steht „zu wenige“.': 'If the AI gave, say, a 70 % chance of a higher price, the price should have risen in about 70 % of such cases. Below 5 cases it reads “too few”.',
  'Bilanz / unabhängig': 'Record / independent',
  'Ausgewertete Prognosen aus dem Archiv. Unabhängig sind die, deren Zeiträume sich nicht überschneiden – nur sie zählen als eigene Belege. Unter 10 unabhängigen ist die Bilanz ein erster Eindruck.': 'Evaluated forecasts from the archive. Independent are those whose periods do not overlap; only they count as separate evidence. Below 10 independent ones the record is a first impression.',
  'Bilanz deiner Prognosen:': 'Record of your forecasts:',
  '{n} ausgewertet, {k} unabhängig · im 80 %-Bereich {p}': '{n} evaluated, {k} independent · in 80 % range {p}',
  'noch keine ausgewertet': 'none evaluated yet',
  'Details …': 'Details …',
  'Alle archivierten Prognosen und die Bilanz löschen?': 'Delete all archived forecasts and the record?',
  'Archiv löschen': 'Clear archive',
  'Soll: {p}': 'Target: {p}',
  'unter 40 %': 'below 40 %',
  '40–60 %': '40–60 %',
  'über 60 %': 'above 60 %',
  'KI sagte': 'AI said',
  'Ø Chance': 'avg. chance',
  'Kurs stieg': 'price rose',
  'Fälle': 'cases',
  'zu wenige': 'too few',
  'Prüfe frühere Prognosen …': 'Checking earlier forecasts …',
  '{n} frühere Prognosen über je {steps} Kerzen, jede mit dem echten Verlauf danach verglichen.': '{n} earlier forecasts of {steps} candles each, every one compared with what really followed.',
  'Wie oft lag der echte Kurs im Bereich?': 'How often was the real price inside the range?',
  '80 %-Bereich an den jüngeren {n} Rückblicken: ohne Anpassung {raw}, angepasst {calibrated} (Faktor {f}, nur aus den älteren berechnet).': '80 % range on the newer {n} backtests: unadjusted {raw}, adjusted {calibrated} (factor {f}, computed from the older ones only).',
  'Wird ab 10 Rückblicken geprüft.': 'Checked from 10 backtests on.',
  'Genauigkeit': 'Accuracy',
  'Ø Abweichung {error} · Richtung {hits}/{runs} richtig': 'avg. error {error} · direction {hits}/{runs} right',
  'Noch keine Prognose für {label} ausgewertet. Das geschieht, sobald ihr Zeitraum vorbei ist – beim Öffnen des Werts oder beim App-Start.': 'No forecast for {label} evaluated yet. That happens once its period is over: when the symbol is opened or the app starts.',
  'Archivieren ist ausgeschaltet (Prognose-Einstellungen).': 'Archiving is switched off (forecast settings).',
  '{n} deiner Prognosen ausgewertet, davon {k} unabhängig (Zeiträume ohne Überschneidung).': '{n} of your forecasts evaluated, {k} of them independent (periods without overlap).',
  'Noch zu wenige für eine sichere Aussage.': 'Still too few for a firm conclusion.',
  'Wie oft lag der echte Kurs im Bereich (wie angezeigt)?': 'How often was the real price inside the range (as shown)?',
  'Ohne Anpassung: 80 %-Bereich {p}': 'Unadjusted: 80 % range {p}',
  'Ø Abweichung {error} · Richtung {p} richtig': 'avg. error {error} · direction {p} right',
  'Prognose-Qualität': 'Forecast quality',
  'Bilanz': 'Record',
  'Erst eine KI-Prognose berechnen.': 'Compute an AI forecast first.',
  '{n} Schritte': '{n} steps',
  'zu wenig Tageshistorie für eine Prognose': 'too little daily history for a forecast',
  'Tageskurse ließen sich nicht laden': 'daily prices could not be loaded',
  'das Prognosemodell lief nicht': 'the forecast model did not run',
  'ohne Prognosemodell gestartet': 'started without the forecast model',
  'gering': 'low',
  'mittel': 'medium',
  'hoch': 'high',
  'eher steigend': 'leaning up',
  'eher fallend': 'leaning down',
  'keine klare Richtung': 'no clear direction',
  'unter dem 90 %-Bereich': 'below the 90 % range',
  'im 90 %-Bereich': 'in the 90 % range',
  'im 80 %-Bereich': 'in the 80 % range',
  'im 50 %-Bereich': 'in the 50 % range',
  'über dem 90 %-Bereich': 'above the 90 % range',
  'Ohne Chronos-Abgleich: {reason}.': 'Without Chronos comparison: {reason}.',
  'Vom Programm berechnet, nicht von einem Sprachmodell: Passt die Einschätzung der Agenten zur täglichen Chronos-2-Prognose? Nur der Markt-Analyst hat diese Prognose samt Rückblick gesehen.': 'Computed by the program, not by a language model: does the agents’ rating match the daily Chronos-2 forecast? Only the market analyst saw that forecast, together with its backtest.',
  'Abgleich mit Chronos-2': 'Comparison with Chronos-2',
  'Markt-Analyst nicht gewählt: Chronos ging nicht in die Analyse ein.': 'Market analyst not selected: Chronos was not part of the analysis.',
  'Markt-Analyst: Chronos {level} gewichtet – {reason}': 'Market analyst: Chronos weighted {level} – {reason}',
  'Markt-Analyst: Gewichtung nicht angegeben': 'Market analyst: weighting not stated',
  'Richtung: Chronos {trend}': 'Direction: Chronos {trend}',
  'passt zur Einschätzung': 'matches the rating',
  'widerspricht der Einschätzung': 'contradicts the rating',
  'kein klarer Vergleich': 'no clear comparison',
  'Kursziel {zone} · {p} Chance, dass der Kurs nach {n} Handelstagen darüber liegt': 'Price target {zone} · {p} chance the price is above it after {n} trading days',
  'Stop-Loss: {p} Chance, dass der Kurs am Ende des Zeitraums darunter liegt (ob er zwischendurch berührt wird, sagt Chronos nicht; der Stop stützt sich teils auf den Marktbericht)': 'Stop-loss: {p} chance the price is below it at the end of the period (Chronos cannot say whether it is touched on the way; the stop partly rests on the market report)',
  'Tages-Prognose: {runs} Rückblicke, im 80 %-Bereich {in80}': 'Daily forecast: {runs} backtests, in 80 % range {in80}',
  'Tages-Prognose ohne Rückblick (zu wenig Historie)': 'Daily forecast without backtest (too little history)',
  'Stand {date} · {pair} · Tageskerzen': 'As of {date} · {pair} · daily candles',
  'Lade Tageskurse für den Abgleich mit Chronos-2 …': 'Loading daily prices for the comparison with Chronos-2 …',
  'Tages-Prognose wird berechnet …': 'Computing the daily forecast …',
  'Für den Abgleich mit Chronos-2 wird einmalig das Prognosemodell geladen (ca. 480 MB).': 'For the comparison with Chronos-2 the forecast model is downloaded once (about 480 MB).',
  'Modell jetzt laden': 'Download model now',
  'Ohne Chronos analysieren': 'Analyze without Chronos',
  'Am Handy nicht verfügbar': 'Not available on the phone',
  'Mehr': 'More',
  'Anzeigename': 'Display name',
  'Ordner „{name}“ mit allen Werten löschen?': 'Delete folder “{name}” with all its symbols?',
  'Aktien, ETF oder Krypto suchen': 'Search stocks, ETFs or crypto',
  'Verschieben': 'Move',
  'Werkzeug wählen': 'Pick a tool',
  'Zeichenwerkzeuge': 'Drawing tools',
  'Zeichnen beenden': 'Finish drawing',
  'Zeichnen': 'Draw',
  'Punkt setzen': 'Set point',
  'Zeichnung löschen': 'Delete drawing',
  'Fadenkreuz schieben · ⊕ setzt Punkt {n} von {total}': 'Move the crosshair · ⊕ sets point {n} of {total}',
  'Lizenzdatei nicht gefunden': 'License file not found',
  'Chart teilen': 'Share chart',
  'Der Key wird verschlüsselt im Schlüsselspeicher des Handys gespeichert.': 'The key is stored encrypted in the phone’s keystore.',
  'Bitte einen Kurs eingeben (aktueller Kurs nötig).': 'Please enter a price (the current price is needed).',
  'Der Kurs liegt schon dort.': 'The price is already there.',
  Alarm: 'Alarm',
  'Aktueller Kurs nötig.': 'Needs the current price.',
  'Diese Linie hat hier keinen Preis.': 'This line has no price here.',
  'bis {date}': 'until {date}',
  'ohne Ende': 'no end',
  'Ende entfernen': 'Remove end',
  'Zeichnung fehlt': 'Drawing missing',
  'berührt {time} bei {price}': 'touched {time} at {price}',
  'abgelaufen {date} · nicht berührt': 'expired {date} · not touched',
  'Linie jetzt {price}': 'line now {price}',
  'jetzt {price}': 'now {price}',
  'aktuell {price}': 'now {price}',
  'Kurs für den Alarm': 'Alarm price',
  'Alarm setzen': 'Set alarm',
  'Geprüft wird etwa alle 15 Minuten, auch bei geschlossener App; schneller mit „Sofort-Alarme“ in den Einstellungen.': 'Checked about every 15 minutes, even with the app closed; faster with “Instant alarms” in the settings.',
  'Noch keine Kurs-Alarme.': 'No price alarms yet.',
  'erreicht {time}': 'reached {time}',
  'nicht prüfbar: keine Kursquelle für diesen Wert': 'cannot be checked: no price source for this symbol',
  'aktiv': 'active',
  'Wieder scharf schalten': 'Arm again',
  'Alarm löschen': 'Delete alarm',
  '{name} hat {price} erreicht': '{name} reached {price}',
  '{name} · {line} berührt': '{name} · {line} touched',
  'bei {price}': 'at {price}',
  'bei {price} · Einstieg {entry} wurde vorher nicht erreicht': 'at {price} · entry {entry} was not reached before',
  'bei {price} · Ziel und Stop in derselben Kerze': 'at {price} · target and stop in the same candle',
  '{side}-{part}': '{side} {part}',
  Ziel: 'Target',
  Trendlinie: 'Trend line',
  Strahl: 'Ray',
  'Waagrechte Linie': 'Horizontal line',
  'Kanal {side}': 'Channel {side}',
  'Rechteck {side}': 'Rectangle {side}',
  oben: 'top',
  Mitte: 'middle',
  unten: 'bottom',
  'Fib {level}': 'Fib {level}',
  'Fib-Erweiterung {level}': 'Fib extension {level}',
  Linie: 'Line',
  'Kurs-Alarm von KandleOS': 'Price alarm from KandleOS',
  'Kurs-Alarm …': 'Price alarm …',
  'Kurs-Alarme': 'Price alarms',
  'Alarme': 'Alarms',
  'Kurs-Alarme für {symbol}': 'Price alarms for {symbol}',
  'Tab {n} von {count}': 'Tab {n} of {count}',
  Tabs: 'Tabs',
  '+ Neuer Tab': '+ New tab',
  'Lange drücken zeigt alle Tabs': 'Long-press to see all tabs',
  'Anzeige und Analyse …': 'Display and analysis …',
  Vollbild: 'Full screen',
  'Vollbild beenden': 'Exit full screen',
  '{n} Werte': '{n} symbols',
  '{n} Wert': '{n} symbol',
  KI: 'AI',
  'Sofort-Alarme': 'Instant alarms',
  'Kurs-Alarme alle 15 Sekunden prüfen statt etwa alle 15 Minuten. Solange Alarme aktiv sind, zeigt Android dafür einen Dauer-Hinweis; das kostet mehr Akku. Bei ausgeschaltetem Bildschirm kann Android die Prüfung verzögern.': 'Check price alarms every 15 seconds instead of about every 15 minutes. While alarms are armed, Android shows a permanent notification for it; this uses more battery. With the screen off, Android may delay the checks.',
  'Gespeicherter Stand, keine neuen Kurse: {error}': 'Stored data, no new prices: {error}',
  'Die Sicherung wäre größer als 50 MB (zu viele gespeicherte Analysen).': 'The backup would be larger than 50 MB (too many saved analyses).',
  'Alle löschen': 'Delete all',
  'Zur Watchlist hinzufügen …': 'Add to watchlist …',
  'Zu „{name}“ hinzugefügt': 'Added to “{name}”',
  'Neuer Ordner …': 'New folder …',
  'Anlegen': 'Create',
  'Keine Internetverbindung': 'No internet connection',
  'Keine Antwort vom Server': 'No answer from the server',
  'Änderungen konnten nicht gespeichert werden ({error}). Ist der Speicher des Handys voll?':
    'Changes could not be saved ({error}). Is the phone storage full?',
  'Port {port} ist belegt': 'Port {port} is in use',
  'Handy-Kopplung ist aus': 'Phone pairing is off',
  'Ungültige Adresse': 'Invalid address',
  'Beenden': 'Quit',
  'Es läuft eine Analyse. KandleOS beenden und die Analyse abbrechen?': 'An analysis is running. Quit KandleOS and cancel the analysis?',
  'Handy-Kopplung aus': 'Turn phone pairing off',
  'KandleOS läuft im Infobereich weiter': 'KandleOS keeps running in the notification area',
  'Über das Symbol im Infobereich öffnen oder beenden.': 'Open or quit it from its icon in the notification area.',
  'Handy koppeln': 'Pair a phone',
  'VPN-Adresse oder Hostname (optional, kommt mit in den QR-Code)': 'VPN address or host name (optional, goes into the QR code)',
  'zuletzt gesehen {when}': 'last seen {when}',
  '„{name}“ entkoppeln? Das Handy verliert sofort den Zugang.': 'Unpair “{name}”? The phone loses access at once.',
  'Beim Anmelden starten (im Infobereich)': 'Start at login (in the notification area)',
  'Mit Windows starten (im Infobereich)': 'Start with Windows (in the notification area)',
  'PC erreichbar': 'PC reachable',
  Kursfehler: 'Price error',
  'Kursfehler: {error}': 'Price error: {error}',
  'PC aus': 'PC off',
  'PC nicht erreichbar, oder der Code ist abgelaufen oder schon benutzt. Ist das Handy im selben WLAN oder im VPN? Blockt eine Firewall am PC (z. B. Portmaster) die Verbindung?':
    'PC not reachable, or the code has expired or was already used. Is the phone on the same Wi-Fi or in the VPN? Is a firewall on the PC (e.g. Portmaster) blocking the connection?',
  'Das ist kein KandleOS-Kopplungscode.': 'This is not a KandleOS pairing code.',
  'Mit PC koppeln': 'Pair with PC',
  'Den ganzen Code mit etwas Rand in den Rahmen halten, nicht zu nah.': 'Hold the whole code inside the frame with some margin, not too close.',
  'Die App darf die Kamera nicht nutzen. In den Android-Einstellungen bei KandleOS die Kamera erlauben, oder den Code am PC kopieren und hier einfügen.':
    'The app may not use the camera. Allow the camera for KandleOS in the Android settings, or copy the code on the PC and paste it here.',
  'Kopple …': 'Pairing …',
  'Code einfügen und koppeln': 'Paste code and pair',
  'Koppeln gleicht Watchlist, Zeichnungen, Chart-Stände und Alarme mit KandleOS am PC ab und übernimmt dessen Kurs-Keys.':
    'Pairing syncs the watchlist, drawings, saved charts and alarms with KandleOS on your PC and takes over its stock data keys.',
  'KandleOS am PC öffnen; Handy und PC im selben WLAN.': 'Open KandleOS on the PC; phone and PC on the same Wi-Fi.',
  'Am PC: Einstellungen → Handy koppeln → Jetzt koppeln. Ein QR-Code erscheint.': 'On the PC: Settings → Pair a phone → Pair now. A QR code appears.',
  'Hier auf „Mit PC koppeln“ tippen und den Code scannen.': 'Tap “Pair with PC” here and scan the code.',
  'erreichbar': 'reachable',
  'PC aus · zuletzt {when}': 'PC off · last seen {when}',
  'Vom PC entkoppeln? Die vom PC übernommenen Kurs-Keys werden auf dem Handy gelöscht. Am PC das Gerät unter „Handy koppeln“ ebenfalls entfernen.':
    'Unpair from the PC? The stock data keys taken over from the PC are deleted on the phone. Remove the device under “Pair a phone” on the PC as well.',
  'Entkoppeln': 'Unpair',
  'Vom PC übernommen – Kursquelle und Keys am PC ändern.': 'Taken over from the PC. Change the stock source and keys there.',
  'Tab vom Handy': 'Tab from phone',
  'Geprüft wird, solange KandleOS läuft – mit Handy-Kopplung auch im Infobereich. Ein gekoppeltes Handy prüft zusätzlich selbst.':
    'Checked while KandleOS runs, with phone pairing also from the notification area. A paired phone checks on its own as well.',
  '(Handy)': '(phone)',
  'Beim ersten Abgleich übernimmt das Handy die Tabs vom PC. Deine Handy-Tabs mit Zeichnungen werden als Chart-Stände „Tab vom Handy“ gespeichert.':
    'On the first sync the phone takes over the tabs from the PC. Your phone tabs with drawings are kept as saved charts “Tab from phone”.',
  'erreichbar · Abgleich fehlgeschlagen': 'reachable · sync failed',
  'erreichbar · kein Abgleich: KandleOS am PC aktualisieren': 'reachable · no sync: update KandleOS on the PC',
  'erreichbar · kein Abgleich: KandleOS-App am Handy aktualisieren': 'reachable · no sync: update the KandleOS app on the phone',
  'Handy-Kopplung funktioniert nicht': 'Phone pairing is not working',
  'Allgemein': 'General',
  'Kursdaten': 'Market data',
  'gilt nach „Speichern“': 'applies after “Save”',
  'Windows-Firewall: KandleOS darf Verbindungen aus deinem Netz annehmen (nur Port {port}).': 'Windows firewall: KandleOS may accept connections from your network (port {port} only).',
  'Windows-Firewall einrichten': 'Set up Windows firewall',
  'Erlaubt nur KandleOS, nur Port {port} und nur Geräte aus deinem Netz – auch wenn das Netz in Windows „Öffentlich“ ist. Windows fragt dafür einmal nach Administrator-Rechten.': 'Allows only KandleOS, only port {port} and only devices on your network, even if Windows treats the network as “Public”. Windows asks once for administrator rights.',
  'Die Firewall-Regel wurde nicht angelegt (Abfrage abgebrochen?).': 'The firewall rule was not created (prompt canceled?).',
  'Der Programmpfad enthält ungewöhnliche Zeichen; bitte die Regel von Hand anlegen.': 'The program path contains unusual characters; please create the rule by hand.',
  'Am PC: Einstellungen → Handy koppeln → Jetzt koppeln. Dann den Code hier scannen.': 'On the PC: Settings → Pair a phone → Pair now. Then scan the code here.',
  'Einen Moment …': 'One moment …',
  'Das hat nicht geklappt. Ohne diese Erlaubnis erreicht das Handy den PC meist nicht.': 'That did not work. Without this permission the phone usually cannot reach the PC.',
  'Windows fragt gleich, ob KandleOS Verbindungen aus deinem Heimnetz annehmen darf. Bitte mit „Ja“ bestätigen.': 'Windows will ask whether KandleOS may accept connections from your home network. Please confirm with “Yes”.',
  'Trotzdem weiter': 'Continue anyway',
  'Nochmal versuchen': 'Try again',
  'Weiter': 'Continue',
  'Scanne den Code in der KandleOS-App am Handy: Menü ⋮ → Mit PC koppeln.': 'Scan the code in the KandleOS app on your phone: menu ⋮ → Pair with PC.',
  'Gültig noch {s} s.': 'Valid for {s} s.',
  'Neuen Code anzeigen': 'Show a new code',
  'Kamera geht nicht?': 'Camera not working?',
  'Code kopieren': 'Copy the code',
  'Code kopiert ✓': 'Code copied ✓',
  'und in der App einfügen.': 'and paste it in the app.',
  'Klappt nicht?': 'Not working?',
  'Ist das Handy im selben WLAN wie dieser PC?': 'Is the phone on the same Wi-Fi as this PC?',
  'Ist die KandleOS-App auf dem Handy auf dem neuesten Stand?': 'Is the KandleOS app on the phone up to date?',
  'Auf diesem PC läuft {name}. Erlaube dort KandleOS eingehende Verbindungen im Heimnetz.': '{name} is running on this PC. Allow incoming connections on your home network for KandleOS there.',
  '„{name}“ ist gekoppelt. Watchlist, Zeichnungen und Alarme gleichen sich ab jetzt von selbst ab.': '“{name}” is paired. Watchlist, drawings and alarms now sync on their own.',
  'Watchlist, Zeichnungen und Alarme mit der KandleOS-App auf dem Handy abgleichen.': 'Sync the watchlist, drawings and alarms with the KandleOS app on your phone.',
  'Ausgeschaltet – gekoppelte Handys erreichen den PC gerade nicht.': 'Turned off. Paired phones cannot reach the PC right now.',
  'Einschalten': 'Turn on',
  'Weiteres Handy koppeln': 'Pair another phone',
  'Jetzt koppeln': 'Pair now',
  'Beim Schließen des Fensters läuft KandleOS im Infobereich weiter, damit das Handy den PC erreicht.': 'When you close the window, KandleOS keeps running in the notification area so the phone can reach the PC.',
  'Erweitert': 'Advanced',
  'Handy-Kopplung eingeschaltet (verschlüsselt, nur gekoppelte Geräte, Port {port})': 'Phone pairing turned on (encrypted, paired devices only, port {port})',
  'Die Analyse ist fertig, ließ sich aber nicht laden': 'The analysis is done but could not be loaded',
  'Die Analyse am PC wurde unterbrochen': 'The analysis on the PC was interrupted',
  'Am PC gestartet: Analyse von {symbol} läuft · {time}': 'Started on the PC: analysis of {symbol} running · {time}',
  'Vom Handy gestartet: Analyse von {symbol} läuft · {time}': 'Started from the phone: analysis of {symbol} running · {time}',
  'Die Analyse läuft auf deinem PC. Dafür das Handy mit dem PC koppeln: Menü ⋮ → „Mit PC koppeln“.':
    'The analysis runs on your PC. For that, pair the phone with the PC: menu ⋮ → “Pair with PC”.',
  'PC nicht erreichbar – die Analyse läuft auf dem PC. Gespeicherte Analysen siehst du trotzdem.': 'PC not reachable. The analysis runs on the PC. Saved analyses are still shown.',
  'Die KI-Prognose rechnet KandleOS auf deinem PC. Dafür das Handy einmal mit dem PC koppeln. Jetzt koppeln?':
    'KandleOS on your PC computes the AI forecast. For that, pair the phone with the PC once. Pair now?',
  'PC nicht erreichbar. Die KI-Prognose rechnet dein PC – ist er an und im selben WLAN oder VPN?': 'PC not reachable. Your PC computes the AI forecast. Is it on and on the same Wi-Fi or VPN?',
  'Das Prognosemodell fehlt am PC. Jetzt am PC laden (ca. 480 MB)?': 'The forecast model is missing on the PC. Download it on the PC now (about 480 MB)?',
  Laden: 'Download',
  Verwerfen: 'Discard',
  'Neu laden': 'Reload',
  Ersetzen: 'Replace',
  Überschreiben: 'Overwrite',
  // Chart error boundary
  'Der Chart konnte nicht angezeigt werden.': 'The chart could not be shown.',
  'Erneut versuchen': 'Try again',
  'KandleOS konnte nicht angezeigt werden.': 'KandleOS could not be shown.',
  // Symbol search: filter and kind of each hit
  Alle: 'All',
  Aktien: 'Stocks',
  ETFs: 'ETFs',
  ETF: 'ETF',
  Fonds: 'Fund',
  Index: 'Index',
  Future: 'Future',
  Währung: 'Currency',
  'Art der Werte': 'Kind of symbols',
  // Events: short amounts on markers
  '{n} T{cur}': '{n}K {cur}',
  '{n} Mio {cur}': '{n}M {cur}',
  // Events list (Watchlist tab and phone sheet)
  'Events': 'Events',
  'Vorstand': 'Executive board',
  'Aufsichtsrat': 'Supervisory board',
  'Führungskraft': 'Senior manager',
  'nahestehend': 'closely associated',
  '8-K': '8-K',
  'News': 'News',
  'Übertragung': 'Transfer',
  'VERK.': 'SELL',
  'KAUF': 'BUY',
  'Cluster: {n} Insider kaufen binnen 5 Tagen': 'Cluster: {n} insiders buy within 5 days',
  'zusammen {sum}': 'together {sum}',
  '8-K-Meldung bei der SEC': '8-K filing with the SEC',
  'Rolle unbekannt': 'role unknown',
  'ca. {n} Stk.': 'approx. {n} shares',
  '{n} Stk.': '{n} shares',
  'Erster Kauf dieser Person im Zeitraum': 'First buy by this person in the period',
  '{n}. Kauf dieser Person im Zeitraum': 'Buy no. {n} by this person in the period',
  'stockt Bestand um {p} % auf': 'adds {p} % to the holding',
  'verkauft {p} % des Bestands': 'sells {p} % of the holding',
  'Kurs seitdem {p}': 'Price since {p}',
  'Übertragung außerhalb der Börse': 'Transfer outside the exchange',
  'Geschäft {a} · am selben Tag öffentlich': 'Deal {a} · public the same day',
  'Geschäft {a} · öffentlich seit {b} ({n} Tage später)': 'Deal {a} · public since {b} ({n} days later)',
  'Für diese Börse gibt es keine offene Quelle.': 'There is no open source for this exchange.',
  'Insider-Daten gibt es beim Heimat-Wert.': 'Insider data is available on the home listing.',
  '{source} ist gerade nicht erreichbar.': '{source} cannot be reached right now.',
  'Die Liste kann unvollständig sein (sehr viele Meldungen).': 'The list may be incomplete (very many filings).',
  'Insider-Daten kommen über den gekoppelten PC.': 'Insider data comes through the paired PC.',
  'Auf Tageskerzen wechseln': 'Switch to daily candles',
  '12 Monate: {buys} · {sells}': '12 months: {buys} · {sells}',
  '1 Kauf': '1 buy',
  '{n} Käufe': '{n} buys',
  '1 Verkauf': '1 sell',
  '{n} Verkäufe': '{n} sells',
  'Stand: vor {n} Min.': 'As of {n} min. ago',
  'Geschäfte der letzten Tage können noch fehlen (BaFin meist 0–5 Tage, USA bis 2 Handelstage).': 'Deals of the last few days may still be missing (BaFin usually 0–5 days, US up to 2 trading days).',
  'Insider': 'Insider',
  'Meldungen': 'Filings',
  'Marker nur für die geladenen Tage – Tageskerzen zeigen alle.': 'Markers only for the loaded days; daily candles show all.',
  'Lade Events …': 'Loading events …',
  'Ohne Gewähr für Vollständigkeit.': 'No guarantee of completeness.',
  // Events: hover box in the chart
  'Cluster-Kauf': 'Cluster buy',
  // Events: one day of delay
  'Geschäft {a} · öffentlich seit {b} (1 Tag später)': 'Deal {a} · public since {b} (1 day later)',
  // Events: on/off and honest empty cases
  'Events ausschalten': 'Switch events off',
  'Events einschalten': 'Switch events on',
  'Events sind aus.': 'Events are off.',
  'Keine gemeldeten Käufe oder Verkäufe von Aktien in den letzten 12 Monaten. Melden müssen nur Führungskräfte und ihnen nahestehende Personen, seit 2026 erst ab 50.000 € im Jahr.': 'No reported buys or sells of shares in the last 12 months. Only managers and persons closely associated with them must report, and since 2026 only from €50,000 a year.',
  'Keine Käufe oder Verkäufe an der Börse in den letzten 12 Monaten.': 'No buys or sells on the exchange in the last 12 months.',
  'Ausgeblendete Meldungen ohne Kauf oder Verkauf von Aktien: {n} (z. B. Optionsausübungen, Zuteilungen, Schenkungen, Derivate).': 'Hidden filings without a buy or sell of shares: {n} (e.g. option exercises, awards, gifts, derivatives).',
  // Events: hover box with many entries
  '+ {n} weitere – in der Liste': '+ {n} more – in the list',
  // Events: no Finnhub key
  'Mit einem kostenlosen Finnhub-Key siehst du hier Insider-Käufe und -Verkäufe, 8-K-Meldungen und Firmen-News zu diesem Wert.': 'With a free Finnhub key you see insider buys and sells, 8-K filings and company news for this stock here.',
  'Finnhub-Key eintragen': 'Enter Finnhub key',
  // Events: phone card
  'Alle Events': 'All events',
  // Events: BaFin through the PC
  'über den gekoppelten PC': 'through the paired PC',
  // Phone menu groups
  'Chart': 'Chart',
  'App': 'App',
  // Events: US listing (ADR) hint
  '{symbol} öffnen': 'Open {symbol}',
  // Events: US listing (ADR) hint
  'Beim US-Wert {symbol} ({exchange}) melden Vorstände ihre Geschäfte seit März 2026 bei der SEC.': 'For the US listing {symbol} ({exchange}), directors and officers report their deals to the SEC since March 2026.',
  // Events: phone without its PC, German listing without ISIN
  'Insider-Daten kommen über den gekoppelten PC – bitte KandleOS am PC aktualisieren.': 'Insider data comes through the paired PC. Please update KandleOS on the PC.',
  'ISIN unbekannt – BaFin-Daten nicht abrufbar.': 'ISIN unknown, so BaFin data cannot be fetched.',
  // Phone: Events in the ⋮ menu
  'Events · {n} neu': 'Events · {n} new',
  'Mehr – neue Events': 'More – new events',
  // Watchlist: sorting and markers (PC and phone)
  Sortieren: 'Sort',
  'Eigene Reihenfolge': 'Custom order',
  'Tagesänderung – stärkste zuerst': 'Daily change – strongest first',
  'Tagesänderung – schwächste zuerst': 'Daily change – weakest first',
  'Name A–Z': 'Name A–Z',
  'Kurs-Alarm aktiv': 'Price alarm active',
  'Reihenfolge ändern …': 'Reorder …',
  'Börsen-Nettofluss {coin}': 'Exchange net flow {coin}',
  'auf Börsen {n}': 'on exchanges {n}',
  '+{n} eingezahlt': '+{n} deposited',
  '−{n} abgezogen': '−{n} withdrawn',
  Börsen: 'Exchanges',
  'netto {n} {coin} auf Börsen eingezahlt': 'net {n} {coin} deposited to exchanges',
  'netto {n} {coin} von Börsen abgezogen': 'net {n} {coin} withdrawn from exchanges',
  'Größter Netto-Zufluss seit {d}': 'Largest net inflow since {d}',
  'Größter Netto-Zufluss seit Datenbeginn ({d})': 'Largest net inflow since the data begins ({d})',
  'Größter Netto-Abfluss seit {d}': 'Largest net outflow since {d}',
  'Größter Netto-Abfluss seit Datenbeginn ({d})': 'Largest net outflow since the data begins ({d})',
  'netto ausgeglichen': 'net even',
  ausgeglichen: 'even',
  'rein {n}': 'in {n}',
  'raus {n}': 'out {n}',
  'auf Börsen danach {n}': 'on exchanges after {n}',
  'Schätzung von Coin Metrics': 'Estimate by Coin Metrics',
  'Für Krypto zeigt KandleOS Börsenflüsse – die gibt es nur für BTC und ETH.': 'For crypto, KandleOS shows exchange flows, which exist for BTC and ETH only.',
  '{n} Tage: {net}': '{n} days: {net}',
  'auf Börsen {n} {coin}': 'on exchanges {n} {coin}',
  'Zuflüsse auf Börsen sind keine Verkäufe. Die Zahlen sind Schätzungen von Coin Metrics über rund 24 Börsen und kommen einen Tag später.':
    'Coins moving onto exchanges are not sales. The numbers are estimates by Coin Metrics across about 24 exchanges and arrive a day later.',
  'Auffällige Tage': 'Unusual days',
  'Balken unter dem Chart': 'Bars below the chart',
  'Bestand auf Börsen zeigen': 'Show exchange holdings',
  'Börsenflüsse gibt es nur als Tageswerte – die Balken erscheinen ab Tageskerzen.': 'Exchange flows are daily numbers, so the bars appear from daily candles up.',
  'Daten: Coin Metrics Community ·': 'Data: Coin Metrics Community ·',
  'nur für nicht kommerzielle Nutzung': 'non-commercial use only',
  'Coin Metrics – tägliche Zu- und Abflüsse von BTC und ETH auf Börsen (Schätzung), nur bei eingeschalteten Events und geöffnetem BTC- oder ETH-Chart, höchstens einmal am Tag; gesendet werden nur Coin, Kennzahlen und Zeitraum. Daten unter CC BY-NC 4.0 (nur nicht kommerzielle Nutzung)':
    'Coin Metrics – daily BTC and ETH inflows and outflows on exchanges (estimates), only with events switched on and a BTC or ETH chart open, at most once a day; only the coin, the figures and the date range are sent. Data under CC BY-NC 4.0 (non-commercial use only)',
  'Gespeicherte Daten waren beschädigt': 'Saved data was damaged',
  'Die alte Datei liegt als Kopie im Datenordner; KandleOS startet leer.':
    'The old file is kept as a copy in the data folder; KandleOS starts empty.',
  'Speichern fehlgeschlagen': 'Saving failed',
  'Änderungen werden in dieser Sitzung nicht gespeichert.': 'Changes are not saved in this session.',
  'Gespeicherte Daten gesperrt': 'Saved data locked',
  'Ein anderes Programm hält die Datei fest. Änderungen werden in dieser Sitzung nicht gespeichert; bitte KandleOS neu starten.':
    'Another program is holding the file. Changes are not saved in this session; please restart KandleOS.',
  'Gespeicherte Daten stammen von einer neueren Version': 'Saved data comes from a newer version',
  'Bitte KandleOS aktualisieren. Änderungen werden in dieser Sitzung nicht gespeichert.': 'Please update KandleOS. Changes are not saved in this session.',
  'Nach einem Neustart des Handys laufen sie erst wieder, wenn KandleOS einmal geöffnet wurde; bis dahin prüft Android etwa alle 15 Minuten.':
    'After the phone restarts they only run again once KandleOS has been opened; until then Android checks about every 15 minutes.',
  'Teilen hat nicht geklappt: {error}': 'Sharing did not work: {error}',
  'Chronos-2 · statistische Prognose aus dem Kursverlauf, lokal berechnet. Keine Anlageberatung.': 'Chronos-2 · statistical forecast from the price history, computed locally. Not investment advice.',
  Analyse: 'Analysis',
  Stand: 'Status',
  'Mehrere KI-Agenten werten Nachrichten, Unternehmenszahlen und Stimmung aus und wägen ab. Dauert einige Minuten.': 'Several AI agents evaluate news, company figures and sentiment and weigh them up. Takes a few minutes.',
  'Einrichten geht nur am PC: Prognose-Menü → Reiter „Analyse“ → Einrichten.': 'Setup is only possible on the PC: forecast menu → “Analysis” tab → Set up.',
  'Die Analyse rechnet dein PC. Dafür das Handy einmal mit dem PC koppeln.': 'Your PC runs the analysis. Pair the phone with the PC once for this.',
  Koppeln: 'Pair',
  'PC nicht erreichbar – ist er an und im selben WLAN oder VPN?': 'PC not reachable. Is it on and on the same Wi-Fi or VPN?',
  'Analyse öffnen': 'Open analysis',
  'Noch nicht eingerichtet.': 'Not set up yet.',
  'Analyse läuft seit {n} Min.': 'Analysis running for {n} min.',
  Ansehen: 'View',
  'Eingerichtet · {provider}': 'Set up · {provider}',
  '{model} · {n} Analysten · {r} Debattenrunde(n)': '{model} · {n} analysts · {r} debate round(s)',
  'Letzte Analyse zu {symbol}: {date} · {rating}': 'Last analysis of {symbol}: {date} · {rating}',
  'Noch keine Analyse zu {symbol}': 'No analysis of {symbol} yet',
  'Einrichtung ändern': 'Change setup',
  'Mit TradingAgents prüfen': 'Check with TradingAgents',
  'Adresse ungültig, Beispiel: {url}': 'Invalid address, for example: {url}'
}
