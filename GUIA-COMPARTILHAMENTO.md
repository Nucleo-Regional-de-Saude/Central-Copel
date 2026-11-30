# Guia: ligar o compartilhamento (você e a chefia)

Tempo estimado: 10 a 15 minutos, uma única vez. Custo: o plano gratuito do Firebase (Spark) comporta com folga o uso de duas pessoas.

## Antes de começar
- Confirme com a chefia e, se houver, com a TI que os dados do planejamento podem ficar em um serviço do Google (Firebase). Os dados ficam em um banco do Google Cloud ligado à conta que você usar para criar o projeto.
- Cada pessoa precisa de uma **conta Google**. E-mail Gmail serve. E-mail institucional só serve se for uma conta Google (por exemplo, Google Workspace). Se não for, a pessoa pode criar uma conta Google usando o próprio e-mail institucional ("Usar meu e-mail atual") ou usar um Gmail.
- Tenha em mãos os dois e-mails que terão acesso.

## 1. Criar o projeto
1. Acesse https://console.firebase.google.com e entre com sua conta Google.
2. **Adicionar projeto** → nome: `central-copel` → desative o Google Analytics (não é necessário) → **Criar projeto**.

## 2. Registrar o site (aplicativo Web)
1. Na página inicial do projeto, clique no ícone **</>** (Web).
2. Apelido: `Central COPEL`. Não marque o Firebase Hosting. Clique em **Registrar app**.
3. Aparecerá um bloco `firebaseConfig` com `apiKey`, `authDomain`, `projectId` e `appId`. Deixe essa tela aberta ou copie esses quatro valores.

## 3. Ligar o login com Google
1. Menu **Criação > Authentication** → **Vamos começar**.
2. Aba **Sign-in method** → **Google** → ativar → escolha um e-mail de suporte → **Salvar**.
3. Aba **Configurações > Domínios autorizados** → **Adicionar domínio** → `nucleo-regional-de-saude.github.io`.

## 4. Criar o banco de dados
1. Menu **Criação > Firestore Database** → **Criar banco de dados**.
2. Local: **southamerica-east1 (São Paulo)**. Modo: **produção**. **Criar**.
3. Aba **Regras**: apague o conteúdo e cole o do arquivo `firestore.rules`, trocando os dois e-mails de exemplo pelos e-mails reais (em minúsculas). **Publicar**.

## 5. Preencher o `firebase-config.js`
Abra o arquivo `firebase-config.js` e preencha:

```js
window.COPEL_FIREBASE = {
  apiKey: 'COLE_AQUI',
  authDomain: 'central-copel.firebaseapp.com',
  projectId: 'central-copel',
  appId: 'COLE_AQUI',
  allowedEmails: ['seu.email@gmail.com', 'email.da.chefia@exemplo.com']
};
```

Esses valores identificam o projeto, **não são senhas**. A proteção dos dados vem do login Google e das regras do passo 4. Use exatamente os mesmos e-mails nos dois lugares.

## 6. Publicar e testar
1. Suba os arquivos desta versão no GitHub (como nas versões anteriores).
2. Abra o site. Deve aparecer a tela **Entrar com Google**. Entre com seu e-mail.
3. No primeiro acesso, o sistema baixa um **backup** dos dados do navegador e pede confirmação antes de enviar os dados.
4. Peça à chefia para abrir o site e entrar. Em **Equipe e acesso** vocês dois devem aparecer como online.
5. Teste: altere uma quantidade comprada. Na outra tela, a mudança aparece em alguns segundos.

## Como funciona
- Cada item, processo e documento é gravado separadamente. Se duas pessoas alteram o **mesmo** item quase ao mesmo tempo, vale a gravação mais recente.
- Exclusões também são compartilhadas.
- Cada alteração do planejamento registra autor e horário (aba **Equipe e acesso**).
- Sem internet, o sistema continua funcionando e envia as alterações quando a conexão voltar.
- Para tirar o acesso de alguém: remova o e-mail das regras do Firestore (passo 4) e do `firebase-config.js`.

## Limites desta versão
- Os **snapshots das Revisões SEI** (comparação entre consultas) e o estado de "novidades vistas" continuam locais em cada navegador. Os andamentos usados nos cálculos de tempo são compartilhados.
- Itens do plano não são apagados da nuvem pelas regras, apenas marcados como excluídos.
- A conta que criou o projeto Firebase é a administradora dos dados.
- Antes de usar em produção, faça um teste com dados de exemplo e confirme com a TI.
