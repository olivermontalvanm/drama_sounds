# 🎭 Drama Sounds

Mesa de sonido para audiodramas: reproduce el **narrador** y los **sonidos de fondo** en paralelo, con volumen independiente para cada uno, más un panel de **efectos de sonido** (pasos, tormenta, lluvia, etc.) que se pueden disparar en cualquier momento y superponerse a lo demás.

Es una app 100% estática (HTML/CSS/JS, sin frameworks ni build). No usa audios propios: tú cargas tus propios archivos de audio (mp3, wav, etc.) desde tu computadora, y la app los guarda en el navegador (IndexedDB) para que la próxima vez que la abras ya estén ahí.

## Cómo usarla

Solo necesitas abrir `index.html` en un navegador. Si tu navegador bloquea `IndexedDB`/módulos al abrir el archivo directamente, sírvelo con un servidor estático simple:

```bash
python3 -m http.server 8000
# abre http://localhost:8000
```

o publícalo con GitHub Pages.

## Funciones

- **Narrador**: añade varias intervenciones (una por archivo de audio). Se reproducen una por una, en el orden de la lista: puedes hacer clic en cualquiera para saltar directamente a ella, usar los botones ⏮/⏭, reordenarlas con ↑/↓, y activar "avanzar automáticamente" para que al terminar una empiece la siguiente sola. Volumen propio para toda la voz del narrador.
- **Sonidos de fondo**: añade varios sonidos ambientales (bosque, lluvia, ciudad, etc.). Cada uno tiene su propio play/pausa, volumen y un botón 🔁 para activar/desactivar el bucle (por defecto está en bucle, pero puedes desactivarlo si quieres que suene una sola vez). Además hay un slider de **volumen general de fondo** que sube o baja todos a la vez (multiplicado con el volumen individual de cada uno), para poder ajustarlos a voluntad sin tocar uno por uno.
- **Efectos de sonido**: añade clips cortos (pasos, tormenta, puerta, viento…). Al hacer clic se reproducen una vez y pueden superponerse entre sí y con el narrador/fondo. Cada efecto tiene su propio volumen.
- **Detener todo**: pausa narrador, fondos y cualquier efecto que esté sonando.
- **Persistencia**: todo lo que cargas se guarda en el navegador (IndexedDB), así que al volver a abrir la app tus pistas y volúmenes siguen ahí. Esto es local a cada navegador/dispositivo, no se sube a ningún servidor.

## Estructura

```
index.html      # UI
css/style.css   # estilos
js/db.js        # capa de almacenamiento (IndexedDB)
js/app.js       # lógica de reproducción y mezcla
```
