import { createPrismaClient } from './client';
import type { PrismaClient } from './generated/client';

export type AuthClient = Pick<
  PrismaClient,
  | 'authUser'
  | 'authSession'
  | 'authAccount'
  | 'authVerification'
  | 'authTwoFactor'
  | '$transaction'
  | '$disconnect'
>;

export function createAuthClient(connectionString: string): AuthClient {
  const prisma = createPrismaClient(connectionString);
  return {
    authUser: prisma.authUser,
    authSession: prisma.authSession,
    authAccount: prisma.authAccount,
    authVerification: prisma.authVerification,
    authTwoFactor: prisma.authTwoFactor,
    $transaction: prisma.$transaction.bind(prisma),
    $disconnect: prisma.$disconnect.bind(prisma),
  };
}
