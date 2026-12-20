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
| Seguir al objeto encuadrado | Ficha del encuadre (un análisis) |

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

- **Señalar + pellizcar**: analiza lo que apuntas cuando **sueltas** el pellizco. La mira se queda sobre el objeto y el detector hace zoom donde apuntas para reconocerlo gratis. Si no lo reconoce, sale «¿Qué es esto?» y al pellizcar Claude lo identifica igual. Para que no se dispare solo, el pellizco solo cuenta con la mano firme (no moviéndola rápido) y no repite en menos de 2.5 segundos.
- **Encuadrar con las dos manos**: junta las dos manos, pellizca con las dos y sepáralas en diagonal: se abre un recuadro con las esquinas en tus dedos (sale en ámbar si está muy chico). Al **soltar**, Jarvis toma la foto **solo de lo que quedó adentro**, así Claude ve exactamente lo que elegiste aunque haya más cosas alrededor. Luego el recuadro **sigue al objeto** (verde): se queda sobre él aunque gires la cabeza o lo muevas, y se ajusta al objeto cuando llega la ficha. Si lo pierdes de vista se pone ámbar y lo vuelve a encontrar al regresar. En su panel: **Pausar/Seguir** y **✕** para quitarlo. El seguimiento es gratis (se hace dentro del visor).
- **Tomar un objeto real con la mano**, enseñarlo enfrente de ti y mantener la mano quieta 1.5 segundos (se llena un anillo): lo analiza «en su mano» y la ficha te sigue. Con la mano abajo o moviéndose no se activa.
- **Modelo 3D**: pellizca para agarrarlo y moverlo; con **dos manos** lo escalas y giras. Botones: *Tamaño real*, *A la mano*, *Holograma/Color*, *Girar*.
- **Botones**: tócalos con la punta del dedo, o apunta con el rayo y pellizca.
- **Palma izquierda hacia ti**: menú rápido (*Hablar, Archivo, Calibrar, HUD, Música, Salir*).
- Con la mano abajo, el rayo se oculta para no estorbar.

## Órdenes de voz

Di «Jarvis» y luego la orden (o todo junto: «Jarvis, pon música de…»).

- «¿Qué es esto?», «analiza esto»
- Música: «pon Bohemian Rhapsody», «ponme algo de Bad Bunny», «quiero escuchar a Shakira», «reproduce la rola de…», «¿puedes poner…?», «pon la radio de rock», «pausa», «siguiente», «súbele», «bájale», «quita la música». Si YouTube no se puede (sin saldo o sin búsqueda web), Jarvis te dice por qué y pone radio por internet de ese artista o una estación popular.
- «Muestra el modelo», «tamaño real», «cierra el modelo»
- «Quita el seguimiento» (o «deja de seguir»), «pausa el seguimiento», «sigue el objeto»
- «Abre el archivo», «calibra», «oculta los paneles», «muestra los paneles», «cierra todo»
- «¿Qué hora es?», «¿cómo está la batería?», «diagnóstico de la armadura»
- «Silencio», «apágate»
- Cualquier otra cosa se la pregunta a Claude (si dices «esto» o «aquí», le manda lo que estás viendo).

## Cómo se ven los hologramas

Son luz sobre vidrio ahumado: el texto y las líneas brillan, y el fondo oscurece lo que hay detrás para que se lea sobre cualquier cosa. Cada panel aparece «imprimiéndose» con una línea de barrido, y en el visor un marco fino flota unos milímetros detrás (se ve la profundidad). El texto usa Saira y su tamaño se calcula por lo que mide a la vista, así que se ve igual de grande en todos los paneles. En la PC (Probar en pantalla) el tamaño crece con la ventana.

## Si algo falla

**Primero toca DIAGNÓSTICO** en la tarjeta de la clave (portada). Prueba uno por uno: la clave, el saldo, los dos modelos, la foto, la búsqueda web, YouTube y la radio, y en cada paso que falla dice qué pasó y qué hacer, con el mensaje original de Claude. Cuesta 1 o 2 centavos (por la búsqueda web) y suena música unos segundos. **COPIAR RESULTADO** copia todo el texto.

- **Sin saldo**: la Console necesita créditos propios (platform.claude.com → Billing). La suscripción Claude Pro **no** incluye la API; Max, Ultra y Team traen créditos mensuales para la API que se reclaman ligando una organización de la Console a tu plan.

- **El recuadro no cae sobre el objeto**: menú de la palma → **Calibrar**, pellizca un objeto y mueve el círculo con las flechas hasta que coincida.
- **No te oye al decir «Jarvis»**: vuelve a grabar «Jarvis» en el portal en un lugar con poco ruido, o usa **Hablar** del menú de la palma.
- **Jarvis dice la causa exacta** con su propia frase (aunque no hayas descargado su voz completa) y el detalle se queda escrito en el subtítulo, en la ficha, en el panel de la armadura («Núcleo IA») y en la portada («Último error»): sin saldo, clave no válida, límite de peticiones, servidores saturados, sin internet… Solo menciona los servidores cuando de verdad fallaron los de Claude. Si algo falla dentro del visor (el modelo 3D, por ejemplo), la ficha se queda lista y solo avisa eso.
- **Música**: para buscar la canción en YouTube, Claude necesita saldo y la **búsqueda web activada** en la configuración de tu organización en la Console. Si falta algo, Jarvis te dice cuál y pone radio por internet. Si el visor no deja sonar audio sin un gesto, Jarvis dice «Pellizque cualquier cosa para que suene la música» y suena con el siguiente pellizco. Si nada suena, deja escrito el motivo de YouTube y el de la radio.
- **Sin cámara**: revisa los permisos de la página en el navegador del Quest y que sea un Quest 3 o 3S actualizado.

## Probar en la PC

En el portal toca **Probar en pantalla**: usa la cámara web y el mouse (clic para analizar; **arrastra en un espacio vacío** para encuadrar solo lo que quieres y seguirlo; arrastra el modelo para girarlo y usa la rueda para escalarlo).

## Privacidad

- La clave se guarda solo en el navegador del visor y se manda solo a `api.anthropic.com`.
- La foto de la cámara sale del visor solo cuando analizas algo o le preguntas a Jarvis sobre lo que ves.
- La detección, la palabra «Jarvis», el reconocimiento de voz y la voz de Jarvis corren dentro del visor.
