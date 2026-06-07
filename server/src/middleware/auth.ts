import { Request, Response, NextFunction } from 'express';

const API_TOKEN = process.env.API_TOKEN;

if (!API_TOKEN) {
  console.warn('[Auth] API_TOKEN não definido — endpoints de escrita abertos (apenas para desenvolvimento)');
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  if (!API_TOKEN) {
    next();
    return;
  }

  const auth = req.headers['authorization'];
  if (!auth || !auth.startsWith('Bearer ') || auth.slice(7) !== API_TOKEN) {
    res.status(401).json({ error: 'Não autorizado — token inválido ou ausente' });
    return;
  }

  next();
}
