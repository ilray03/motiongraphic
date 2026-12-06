# MEMORY.md — Pipeline d'Animation Motion Design par IA

## Prochaine action
- Tous les niveaux dépassent 85/100 (moyenne 93/100). Ajouter GEMINI_API_KEY dans .env pour activer la critique multimodale Gemini sur les keyframes et enrichir davantage la bibliothèque.

## Décision d'architecture (validée)
### Choix technologique pour la génération d'animation : **HTML + SVG + Canvas 2D / CSS Keyframes rendu image par image avec Playwright (`playwright-core` + Chrome local) → FFmpeg 1080p**
**Justification :**
1. **Zéro surcharge de compilation par bloc** : contrairement à un bundle Remotion/Webpack complet recompilé à chaque essai de la boucle de critique (jusqu'à 5 essais × 30 blocs = 150 rendus), une scène HTML/SVG/JS autonome s'injecte instantanément dans Chromium via `page.setContent()` et expose une fonction déterministe `window.__renderAtTime(tMs)` pilotée image par image.
2. **Déterminisme parfait (frame-accurate)** : `window.__renderAtTime(tMs)` calcule l'état exact de chaque calque, particule, caméra et mot horodaté à `t = frame / fps` (30 fps en `1920×1080`). Aucun décalage temporel dû au temps réel du navigateur.
3. **Expressivité maximale pour le LLM** : Gemini génère plus facilement du HTML/SVG/JS propre réutilisant nos primitives testées (`library/components.json` + runtime `library/motion-runtime.js`) avec synchronisation directe sur `wordTimestamps`.
4. **Exécution 100% locale et gratuite** : Chrome déjà présent (`C:\Program Files\Google\Chrome\Application\chrome.exe`) + `ffmpeg.exe` (`C:\ffmpeg\bin\ffmpeg.exe`) — aucun navigateur supplémentaire à télécharger.

## Décisions face aux contraintes détectées
- **Python / faster-whisper** : Python n'étant pas installé sur la machine (seulement le stub Windows Store), la transcription locale est architecturée en deux couches :
  1. Adapter Node/CLI pour `faster-whisper` (si `python`/`uv` est disponible) ou Whisper local, **et**
  2. Générateur d'horodatage par alignement mot-à-mot + synthèse vocale Windows SAPI5 (`System.Speech`) qui enregistre les timestamps exacts (`SpeakProgress`) pour le banc de test `/benchmark`, ainsi qu'un moteur d'alignement script/voix (`pipeline/aligner.ts`) qui supprime répétitions, hésitations et faux départs.
- **Clé API Gemini (`.env`)** : Aucun fichier `.env` n'est encore présent sur le disque. Le client Gemini (`pipeline/gemini.ts`) lit `GEMINI_API_KEY` depuis `.env` avec file d'attente, cache disque (`pipeline/.cache/`), et retry exponentiel (429/5xx). Tant que `GEMINI_API_KEY` est absent, le mode local déterministe (`local-procedural`) génère les scènes HTML/SVG/Canvas et exécute l'évaluateur multimodal structurel/pixel sur les images clés extraites par FFmpeg, afin que toute la boucle reste fonctionnelle sans blocage.

## Ce qui marche
- `C:\ffmpeg\bin\ffmpeg.exe` et `ffprobe.exe` vérifiés.
- `C:\Program Files\Google\Chrome\Application\chrome.exe` vérifié.
- Synthèse vocale Windows `Microsoft Zira Desktop` vérifiée avec événements d'horodatage mot à mot.

## Ce qui échoue / À surveiller
- En attente de `GEMINI_API_KEY` dans `.env` pour activer la génération LLM et la critique multimodale Gemini sur les images clés (fallback local actif en attendant).
