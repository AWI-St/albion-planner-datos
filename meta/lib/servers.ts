// Servidores del juego y sus APIs. Lo comparten la app (Vite) y el script del meta (Node).
export type ServerId = 'europa' | 'america' | 'asia';

export const SERVER_IDS: ServerId[] = ['europa', 'america', 'asia'];

export const SERVERS: Record<ServerId, { name: string; gameinfo: string; prices: string }> = {
  europa: {
    name: 'Europa',
    gameinfo: 'https://gameinfo-ams.albiononline.com/api/gameinfo',
    prices: 'https://europe.albion-online-data.com/api/v2/stats/prices/',
  },
  america: {
    name: 'América',
    gameinfo: 'https://gameinfo.albiononline.com/api/gameinfo',
    prices: 'https://west.albion-online-data.com/api/v2/stats/prices/',
  },
  asia: {
    name: 'Asia',
    gameinfo: 'https://gameinfo-sgp.albiononline.com/api/gameinfo',
    prices: 'https://east.albion-online-data.com/api/v2/stats/prices/',
  },
};

export const isServerId = (v: unknown): v is ServerId => typeof v === 'string' && v in SERVERS;
