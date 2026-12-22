import { z } from 'zod';
import { correo, texto } from './http.ts';

// Tipos del catálogo de Hacienda que aplican a quien recibe el curso.
const digitos = (largos: number[], msg: string) =>
  z.string().transform((v) => v.replace(/[\s-]/g, '')).refine((v) => /^\d+$/.test(v) && largos.includes(v.length), msg);
const base = { nombre: texto('nombre o razón social para facturar', 200), correo };

export const receptorDte = z.discriminatedUnion('tipo', [
  z.object({ tipo: z.literal('01'), ...base, dui: z.string().default('').transform((v) => v.replace(/[\s-]/g, '')).refine((v) => v === '' || /^\d{9}$/.test(v), 'El DUI debe tener 9 dígitos.') }),
  z.object({
    tipo: z.literal('03'), ...base,
    nit: digitos([9, 14], 'El NIT debe tener 14 dígitos, o 9 si usa el DUI.'),
    nrc: digitos([2, 3, 4, 5, 6, 7, 8], 'El NRC debe tener entre 2 y 8 dígitos.'),
    giro: texto('actividad económica', 200),
    direccion: texto('dirección', 250),
  }),
  z.object({ tipo: z.literal('11'), ...base, documento: texto('documento de identidad', 30), pais: texto('país', 60), direccion: texto('dirección', 250) }),
], { error: 'Elige el tipo de documento tributario.' });
