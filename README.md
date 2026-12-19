# NEXO · Jarvis en realidad mixta

App web de realidad mixta para **Meta Quest 3 / 3S**, solo con las manos. Señalas o tomas un objeto y Jarvis te da una ficha con datos importantes y un modelo 3D sencillo que puedes agarrar, mover y escalar. También le hablas diciendo «Jarvis», pone música y tiene paneles azules de salud y energía de la armadura.

**Abrir en el visor:** https://matteovazquez727-afk.github.io/lmvr/

Este repositorio antes tenía *Lengua Master VR*; esa versión sigue guardada en el historial de commits.

## Qué gasta y qué no

| Funciona dentro del visor (gratis) | Usa tu clave de Claude Console |
|---|---|
| Detección de objetos (MediaPipe) | Ficha de análisis y modelo 3D |
| Palabra «Jarvis» y reconocimiento de voz (Whisper) | Preguntas a la ficha y charla con Jarvis |
| Voz de Jarvis (Piper) y frases de arranque | Buscar la canción en YouTube (búsqueda web) |
| Archivo de objetos ya analizados | |

Un análisis con el modelo rápido cuesta menos de un centavo de dólar. Cada canción nueva usa la búsqueda web de Claude (unos 1–2 centavos); las canciones que ya pediste se recuerdan y no vuelven a gastar. Pon un límite de gasto mensual en la Console.

## Primera vez en el visor

Abre https://matteovazquez727-afk.github.io/lmvr/ en el **navegador del Quest** (actualizado) y sigue las tarjetas del portal:

1. **Clave de Claude**: en platform.claude.com → *API keys* crea una clave, cópiala y pégala. **Guardar** y **Probar**.
2. **Cámara y micrófono**: **Activar cámara y micrófono** y acepta los permisos. Verás la cámara del visor con los recuadros del detector.
3. **Palabra «Jarvis»**: **Grabar «Jarvis» ×3** y di «Jarvis» tres veces.
4. **Voz y oído**: **Descargar todo ahora** (la primera vez baja unos 130 MB; después queda guardado) y **Probar voz**. La voz de Jarvis es Davefx, la misma voz Piper de tus videos de espíritus; en **Voz** puedes cambiarla a México (Ald).
5. **Entrar a realidad mixta**. Jarvis inicia los sistemas y aparecen los paneles a los lados.

Para que Jarvis sepa dónde están las paredes y muebles, ten hecho el *Space Setup* del Quest. Sin él funciona igual, solo con la cámara.

## Gestos (sin controles)

- **Señalar + pellizcar**: analiza lo que apuntas. Antes de pellizcar, el detector te dice gratis qué cree que es.
- **Tomar un objeto real con la mano** y sostenerlo un segundo: lo analiza «en su mano» (la ficha te sigue).
- **Modelo 3D**: pellizca para agarrarlo y moverlo; con **dos manos** lo escalas y giras. Botones: *Tamaño real*, *A la mano*, *Holograma/Color*, *Girar*.
- **Botones**: tócalos con la punta del dedo, o apunta con el rayo y pellizca.
- **Palma izquierda hacia ti**: menú rápido (*Hablar, Archivo, Calibrar, HUD, Música, Salir*).
- Con la mano abajo, el rayo se oculta para no estorbar.

## Órdenes de voz

Di «Jarvis» y luego la orden (o todo junto: «Jarvis, pon música de…»).

- «¿Qué es esto?», «analiza esto»
- «Pon música de …», «pon la radio de …», «pausa la música», «siguiente», «súbele», «bájale»
- «Muestra el modelo», «tamaño real», «cierra el modelo»
- «Abre el archivo», «calibra», «oculta los paneles», «muestra los paneles», «cierra todo»
- «¿Qué hora es?», «¿cómo está la batería?», «diagnóstico de la armadura»
- «Silencio», «apágate»
- Cualquier otra cosa se la pregunta a Claude (si dices «esto» o «aquí», le manda lo que estás viendo).

## Si algo falla

- **El recuadro no cae sobre el objeto**: menú de la palma → **Calibrar**, pellizca un objeto y mueve el círculo con las flechas hasta que coincida.
- **No te oye al decir «Jarvis»**: vuelve a grabar «Jarvis» en el portal en un lugar con poco ruido, o usa **Hablar** del menú de la palma.
- **Dice que la búsqueda web está desactivada**: actívala en la configuración de la Console. Mientras tanto pone radio.
- **YouTube no suena**: pone una estación de radio parecida en su lugar.
- **Sin cámara**: revisa los permisos de la página en el navegador del Quest y que sea un Quest 3 o 3S actualizado.

## Probar en la PC

En el portal toca **Probar en pantalla**: usa la cámara web y el mouse (clic para analizar, arrastrar para girar el modelo, rueda para escalarlo).

## Privacidad

- La clave se guarda solo en el navegador del visor y se manda solo a `api.anthropic.com`.
- La foto de la cámara sale del visor solo cuando analizas algo o le preguntas a Jarvis sobre lo que ves.
- La detección, la palabra «Jarvis», el reconocimiento de voz y la voz de Jarvis corren dentro del visor.
