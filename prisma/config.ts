// import {PrismaClient} from "@prisma/client"

// declare global{
//     var prisma: PrismaClient
// }

// const client = global.prisma || new PrismaClient();

// if(process.env.NODE_ENV === 'production') globalThis.prisma = client;

// export default client 

import { PrismaClient } from "@prisma/client";

// 👇 On déclare un type global pour éviter les erreurs de typage
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

// 👇 On réutilise une instance existante, sinon on en crée une nouvelle
export const prisma =
  globalForPrisma.prisma ||
  new PrismaClient({
    log: ["error", "warn"], // optionnel mais pratique pour le debug
  });

// 👇 En DEV uniquement : on attache le client à globalThis
if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;

export default prisma;

