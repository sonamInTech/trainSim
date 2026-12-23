# Station voices

The game ships with offline mono Ogg Vorbis clips at 24 kHz. They were generated locally using [Kokoro 82M](https://huggingface.co/hexgrad/Kokoro-82M) via the [ONNX export](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX), with eSpeak NG phonemes and pronunciation corrections. The Hindi voice uses hf_alpha. The English voice blends hf_alpha and bf_emma. The game needs no model, account or API key.

To substitute studio recordings, keep the filenames in `www/audio/pa`. Record a train number and short service name together, leaving the intonation open for the next clause. Record the platform clause with a falling finish. Leave about 45 ms before speech and 90 ms after it. Aim for peaks below −1 dBFS. Supply dry audio because the game adds the chime, equalisation and echo.

For example, the English preview plays `en-attention.ogg`, `en-12314.ogg` and `en-arrive3.ogg`. Hindi uses the same keys with the `hi-` prefix. The catalogue in `www/js/game/paServices.js` maps numbers and formations to takes. Long routes and station details appear in captions. Unlisted numbers, nonstandard delays and specific diversion routes can use device speech.

Run `node scripts/test-network.mjs` to check the service and platform coverage. Listen in Settings using Preview announcement.
