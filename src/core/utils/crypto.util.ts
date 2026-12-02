import crypto from 'crypto';

// Clé AES-256 (32 caractères minimum) : à définir dans CRYPTO_SECRET_KEY.
// La valeur par défaut est conservée UNIQUEMENT pour pouvoir relire les données déjà chiffrées avec elle ;
// elle est publique (dans le code) : définissez CRYPTO_SECRET_KEY en production.
const DEFAULT_KEY = 'default_secret_key_needs_to_be_32_bytes_long';
const SECRET_KEY = process.env.CRYPTO_SECRET_KEY || DEFAULT_KEY;
if (!process.env.CRYPTO_SECRET_KEY && process.env.NODE_ENV === 'production' && process.env.NEXT_PHASE !== 'phase-production-build') {
  console.warn('⚠️ [CryptoUtil] CRYPTO_SECRET_KEY non défini : les identifiants des fournisseurs sont chiffrés avec une clé par défaut PUBLIQUE.');
}
if (process.env.CRYPTO_SECRET_KEY && process.env.CRYPTO_SECRET_KEY.length < 32) {
  console.warn('⚠️ [CryptoUtil] CRYPTO_SECRET_KEY doit faire au moins 32 caractères.');
}
const ALGORITHM = 'aes-256-gcm';

export class CryptoUtil {
  /**
   * Chiffre un objet JSON en une chaîne base64
   */
  static encryptConfig(config: any): string {
    const text = JSON.stringify(config);
    const iv = crypto.randomBytes(12); // Recommandé pour GCM
    const cipher = crypto.createCipheriv(ALGORITHM, Buffer.from(SECRET_KEY.slice(0, 32)), iv);
    
    let encrypted = cipher.update(text, 'utf8', 'base64');
    encrypted += cipher.final('base64');
    const authTag = cipher.getAuthTag().toString('base64');
    
    // On stocke sous la forme: iv:authTag:encryptedData
    return `${iv.toString('base64')}:${authTag}:${encrypted}`;
  }

  /**
   * Déchiffre une chaîne base64 en objet JSON
   */
  static decryptConfig(encryptedDataStr: string): any {
    try {
      const parts = encryptedDataStr.split(':');
      if (parts.length !== 3) {
        throw new Error('Invalid encrypted data format');
      }
      
      const [ivStr, authTagStr, encryptedText] = parts;
      const iv = Buffer.from(ivStr, 'base64');
      const authTag = Buffer.from(authTagStr, 'base64');
      
      const decipher = crypto.createDecipheriv(ALGORITHM, Buffer.from(SECRET_KEY.slice(0, 32)), iv);
      decipher.setAuthTag(authTag);
      
      let decrypted = decipher.update(encryptedText, 'base64', 'utf8');
      decrypted += decipher.final('utf8');
      
      return JSON.parse(decrypted);
    } catch (error) {
      console.error('[CryptoUtil] Error decrypting config', error);
      return {};
    }
  }
}
