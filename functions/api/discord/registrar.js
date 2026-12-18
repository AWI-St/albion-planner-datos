// Cloudflare Pages (GET /api/discord/registrar): da de alta los comandos del bot en Discord (/startraid y los del registro de gremio).
// Se abre una vez tras poner el token del bot (repetirlo no hace daño).
import { APP_DISCORD, discord, json } from '../../../lib/discord.js';

const GESTIONAR_ROLES = String(1 << 28);

export async function onRequestGet({ env }) {
  if (!env.DISCORD_BOT_TOKEN) return json({ error: 'Falta DISCORD_BOT_TOKEN' }, 503);
  try {
    await discord(env, 'PUT', `/applications/${APP_DISCORD}/commands`, [
      {
        name: 'startraid',
        description: 'Publica aquí una raid de Albion Planner, con ping y un hilo para apuntarse',
        contexts: [0],
        integration_types: [0],
        options: [
          { type: 4, name: 'codigo', description: 'El número que te da la app (1 a 9999)', required: true, min_value: 1, max_value: 9999 },
          { type: 8, name: 'rol', description: 'Rol al que hacer ping (por ejemplo @CTA)', required: false },
        ],
      },
      {
        name: 'helpplanner',
        description: 'Cómo funciona el bot de Albion Planner: raids y registro del gremio',
        contexts: [0, 1, 2],
        integration_types: [0],
      },
      // Registro de gremio: solo quien puede gestionar roles (se puede cambiar en Ajustes del servidor › Integraciones).
      {
        name: 'registro-gremio',
        description: 'Qué gremio de Albion cuenta para el registro y qué rol dar a sus miembros',
        contexts: [0],
        integration_types: [0],
        default_member_permissions: GESTIONAR_ROLES,
        options: [
          { type: 3, name: 'gremio', description: 'Nombre exacto del gremio en el juego', required: true, max_length: 40 },
          { type: 8, name: 'rol', description: 'Rol que se da a sus miembros (no hace falta para quitar)', required: false },
          {
            type: 3,
            name: 'servidor',
            description: 'Servidor del juego (Europa si no lo dices)',
            required: false,
            choices: [
              { name: 'Europa', value: 'europa' },
              { name: 'América', value: 'america' },
              { name: 'Asia', value: 'asia' },
            ],
          },
          { type: 5, name: 'apodo', description: 'Poner como apodo el nombre del personaje (sí si no lo dices)', required: false },
          { type: 7, name: 'avisos', description: 'Canal donde avisar de registros y bajas (para oficiales)', required: false, channel_types: [0] },
          { type: 5, name: 'quitar', description: 'Dejar de usar este gremio (y quitar el rol a sus registrados)', required: false },
        ],
      },
      {
        name: 'registro-panel',
        description: 'Publica en este canal el mensaje con el botón «Registrarme»',
        contexts: [0],
        integration_types: [0],
        default_member_permissions: GESTIONAR_ROLES,
      },
      {
        name: 'registro-ver',
        description: 'Los gremios configurados para el registro y cuántos registrados hay',
        contexts: [0],
        integration_types: [0],
        default_member_permissions: GESTIONAR_ROLES,
      },
      {
        name: 'registro-borrar',
        description: 'Quita el registro y el rol a alguien',
        contexts: [0],
        integration_types: [0],
        default_member_permissions: GESTIONAR_ROLES,
        options: [{ type: 6, name: 'usuario', description: 'A quién', required: true }],
      },
      {
        name: 'registro-proteger',
        description: 'Rol que no se quita al salir del gremio (p. ej. @amigos); los demás roles, sí',
        contexts: [0],
        integration_types: [0],
        default_member_permissions: GESTIONAR_ROLES,
        options: [
          { type: 8, name: 'rol', description: 'El rol protegido', required: true },
          { type: 5, name: 'quitar', description: 'Dejar de protegerlo', required: false },
        ],
      },
    ]);
    return json({ ok: true, comandos: ['/helpplanner', '/startraid', '/registro-gremio', '/registro-panel', '/registro-ver', '/registro-borrar', '/registro-proteger'] });
  } catch (e) {
    return json({ error: String(e.message).slice(0, 200) }, 502);
  }
}
