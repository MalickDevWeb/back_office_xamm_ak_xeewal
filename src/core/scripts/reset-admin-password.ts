/**
 * Réinitialise le mot de passe d'un compte administrateur (ou crée le compte de maintenance).
 *
 * Usage (depuis le dossier bac-office) :
 *   npx tsx src/core/scripts/reset-admin-password.ts maintenance_sat1732@gmail.com
 *
 * - Affiche la base visée et demande de taper OUI avant toute modification.
 * - Le mot de passe est saisi de façon masquée (jamais dans l'historique du terminal).
 * - Ne modifie QUE le mot de passe de ce compte (et le réactive s'il était désactivé).
 * - Si le compte n'existe pas, propose de le créer avec le rôle SUPER_ADMIN.
 */
import 'dotenv/config'; // charge bac-office/.env pour afficher la base visée
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import readline from 'readline';

const prisma = new PrismaClient();

// Un seul lecteur pour toutes les questions (sinon les réponses saisies d'avance sont perdues)
const isTTY = !!process.stdin.isTTY;
const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: isTTY });
let muted = false;
(rl as any)._writeToOutput = (s: string) => {
  if (!muted) (rl as any).output.write(s); // saisie masquée : rien ne s'affiche
};
const pending: string[] = [];
const waiting: ((line: string) => void)[] = [];
rl.on('line', (line) => {
  const next = waiting.shift();
  if (next) next(line);
  else pending.push(line);
});

function ask(question: string, hidden = false): Promise<string> {
  process.stdout.write(question);
  muted = hidden && isTTY;
  return new Promise((resolve) => {
    const done = (line: string) => {
      muted = false;
      if (hidden) process.stdout.write('\n');
      resolve(line.trim());
    };
    const ready = pending.shift();
    if (ready !== undefined) done(ready);
    else waiting.push(done);
  });
}

function dbLabel(): string {
  const url = process.env.DATABASE_URL || '';
  const m = url.match(/@([^/:?]+)[^/]*\/([^?]+)/);
  return m ? `${m[2]} sur ${m[1]}` : '(DATABASE_URL non défini)';
}

async function main() {
  const email = (process.argv[2] || '').trim().toLowerCase();
  if (!email || !email.includes('@')) {
    console.error('Usage : npx tsx src/core/scripts/reset-admin-password.ts <email>');
    process.exit(1);
  }

  console.log(`\nBase visée : ${dbLabel()}`);
  const user = await prisma.adminUser.findUnique({ where: { email } });
  if (user) {
    console.log(`Compte trouvé : ${user.name} <${user.email}> — rôle ${user.role}${user.actif ? '' : ' (DÉSACTIVÉ)'}`);
  } else {
    console.log(`Aucun compte avec l'email ${email}. Il sera CRÉÉ avec le rôle SUPER_ADMIN.`);
  }

  const confirm = await ask('Tapez OUI pour continuer : ');
  if (confirm !== 'OUI') {
    console.log('Annulé, rien n’a été modifié.');
    return;
  }

  const pwd = await ask('Nouveau mot de passe (12 caractères minimum) : ', true);
  if (pwd.length < 12) {
    console.error('Mot de passe trop court (12 caractères minimum). Rien n’a été modifié.');
    process.exit(1);
  }
  const pwd2 = await ask('Confirmez le mot de passe : ', true);
  if (pwd !== pwd2) {
    console.error('Les deux saisies ne correspondent pas. Rien n’a été modifié.');
    process.exit(1);
  }

  const hash = await bcrypt.hash(pwd, 10);
  if (user) {
    await prisma.adminUser.update({ where: { id: user.id }, data: { password: hash, actif: true } });
    console.log(`✅ Mot de passe réinitialisé pour ${email}.`);
  } else {
    await prisma.adminUser.create({ data: { email, name: 'Maintenance SAT', password: hash, role: 'SUPER_ADMIN', actif: true } });
    console.log(`✅ Compte ${email} créé (rôle SUPER_ADMIN).`);
  }
  console.log('Vous pouvez vous connecter. (Après 5 échecs récents, attendez 15 minutes.)');
}

main()
  .catch((e) => {
    console.error('Erreur :', e?.message || e);
    process.exit(1);
  })
  .finally(() => {
    rl.close();
    return prisma.$disconnect();
  });
