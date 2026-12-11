# Mapa Riders Free v2.0

Reestruturação moderna do **Mapa Riders Free** em **React Native + Expo (SDK 57) + TypeScript**, preparada para gerar **APK Android** nativo, rodar na Web e usar **Supabase** (Auth + PostgreSQL + RLS) e **Cloudflare R2** (armazenamento de fotos).

## Principais Recursos

- **Autenticação Completa (Supabase Auth):** E-mail/senha, Google e Facebook (`src/services/supabase.ts` e `src/app/login.tsx`).
- **Dashboard & Mapa Interativo:** KM total do grupo ou filtrado por integrante, contagem de viagens realizadas/futuras e mapa Leaflet interativo com alternância Mapa/Satélite (`src/components/InteractiveMap.tsx` e `src/app/(tabs)/index.tsx`).
- **Viagens & Intenções (Públicas ou Privadas):** Cada integrante pode registrar viagens realizadas, viagens marcadas e intenções de viagem escolhendo se ficam visíveis para o grupo ou privadas (`src/app/(tabs)/trips.tsx`).
- **Ranking de Integrantes:** Quilometragem acumulada e contagem de viagens por piloto (`src/app/(tabs)/riders.tsx`).
- **Modo Apresentação (Demo):** Simula integrantes, rotas, intenções e KM para demonstrações sem depender do banco de dados (`src/data/demoData.ts` e toggle em `src/app/(tabs)/settings.tsx`). Para remover na versão final, basta desativar o toggle e remover o arquivo `src/data/demoData.ts`.

## Como Rodar Localmente

```bash
npm install
cp .env.example .env
npm start
```

## Como Gerar o APK Android (Sem precisar hospedar no Git)

O arquivo `eas.json` já está configurado com o perfil `preview` gerando `.apk` diretamente:

```bash
npm install -g eas-cli
eas login
eas build -p android --profile preview
```

Você também pode gerar localmente sem nuvem usando `npx expo prebuild` + Android Studio/Gradle.

## Banco de Dados (Supabase)

Execute o script [supabase/schema.sql](supabase/schema.sql) no **SQL Editor** do seu projeto Supabase para criar tabelas, triggers, views de estatísticas e políticas de **Row Level Security (RLS)**.

## Armazenamento de Fotos (Cloudflare R2)

O serviço [src/services/r2Storage.ts](src/services/r2Storage.ts) utiliza o padrão seguro de **URLs pré-assinadas** via Cloudflare Worker ou Supabase Edge Function (`EXPO_PUBLIC_UPLOAD_API_URL`), evitando expor chaves secretas do R2 dentro do APK.
