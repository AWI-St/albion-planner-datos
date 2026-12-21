// /helpplanner: explica el bot (solo lo ve quien lo escribe). Las partes de configuración, a quien
// puede gestionar roles; los demás ven solo lo que pueden usar.
import { WEB } from './discord.js';

const GESTIONAR_ROLES = 1n << 28n;
const ADMIN = 1n << 3n;
const NARANJA = 0xffb547;

export function ayuda(i) {
  const p = BigInt((i.member && i.member.permissions) || 0);
  const gestor = (p & (GESTIONAR_ROLES | ADMIN)) !== 0n;
  const embeds = [
    {
      title: 'Albion Planner · cómo funciona el bot',
      color: NARANJA,
      description:
        `El bot trabaja con la app **Albion Planner** (Android, o en el navegador: ${WEB}/app/). ` +
        'Sirve para dos cosas, independientes entre sí: **publicar raids** y **registrar a los miembros del gremio**.',
      fields: [
        {
          name: '⚔️ Raids',
          value:
            '1. El caller crea la composición en la app y pulsa **Enlace para apuntarse** (con hora y lugar de salida).\n' +
            '2. En ese enlace, apartado Discord, **Vincular a Discord** da un código de 1 a 9999 (vale 15 minutos; se copia al tocarlo).\n' +
            '3. En el canal: **/startraid código** (y, si quieres, `rol:@CTA` para hacer ping). Sale la lista con cada rol y se abre un hilo.\n' +
            '4. Cada uno pulsa **Apuntarme** y dice qué puede llevar; el caller reparte los roles desde la app o la web (arrastrando, o con **Repartir automático**). **Quitarme** para salir. **Ver mi build** te enseña tu equipo completo y, si tu rol admite dos armas, ahí eliges cuál llevas. En la lista, 🟢 es un rol cubierto y 🟡 uno libre; se actualiza sola.\n' +
            '5. En el hilo se avisa 15 minutos antes, al iniciar y al finalizar la raid, y sale el informe.',
        },
        {
          name: '⏳ Si la raid ya ha empezado',
          value: 'Puedes apuntarte igual, pero quedas **pendiente** hasta que el caller te confirme desde la app. En el split sales aparte, como «entró tarde».',
        },
        {
          name: '📝 Registro del gremio',
          value:
            'Si el servidor lo usa, en el canal de registro hay un botón **Registrarme**: escribe el nombre de tu personaje y, si estás en el gremio del juego, ' +
            'recibes el rol al momento. Si sales del gremio, se te quitan los roles solos (menos los protegidos, como @amigos; se comprueba cada 3 horas). ' +
            'Si acabas de entrar y no te reconoce, espera un rato: el juego tarda en actualizarlo.',
        },
      ],
    },
  ];
  if (gestor)
    embeds.push({
      title: 'Configurar el registro (oficiales)',
      color: NARANJA,
      description:
        'Solo quien puede gestionar roles ve y usa estos comandos. El bot necesita **Gestionar roles** (y **Gestionar apodos** si cambia el apodo), ' +
        'y su rol tiene que estar **por encima** de los roles que da.',
      fields: [
        {
          name: '/registro-gremio',
          value:
            '`gremio` (nombre exacto en el juego) y `rol` que se da. Opcional: `servidor` (Europa si no), `apodo` (pone el nombre del personaje; sí por defecto), ' +
            '`avisos` (canal de oficiales con registros y bajas) y `quitar` (deja de usar ese gremio). Hasta 10 gremios, p. ej. los de una alianza.',
        },
        { name: '/registro-panel', value: 'Publica en el canal el mensaje con el botón **Registrarme**.' },
        { name: '/registro-proteger', value: 'Roles que el bot nunca quita (p. ej. @amigos). A quien sale del gremio se le quitan todos los demás. Con `quitar`, deja de protegerlo.' },
        { name: '/registro-ver', value: 'Los gremios configurados, cuántos registrados hay y los roles protegidos.' },
        { name: '/registro-borrar', value: 'Quita el registro y el rol a alguien (por ejemplo, si registró un personaje que no es suyo).' },
      ],
    });
  embeds[embeds.length - 1].footer = { text: `Privacidad: ${WEB}/privacidad.html` };
  return { type: 4, data: { flags: 64, embeds } };
}
