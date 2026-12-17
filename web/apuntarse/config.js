// Conexión pública a Supabase para la página de apuntarse. La clave publicable es pública por
// diseño: la seguridad está en la base de datos (RLS y funciones). La tarea «Datos» la reescribe
// con las variables del repositorio SUPABASE_URL y SUPABASE_ANON_KEY al publicar en GitHub Pages;
// Cloudflare Pages publica esta copia tal cual. «discord: true»: la dirección de la página está permitida en Supabase.
window.ALBION_CONFIG = { url: "https://ecxsdhrcjmzzygefslzp.supabase.co", key: "sb_publishable_a2dq5UIdfGq71RWzmOj3CA_xaEk1KUV", discord: true };
