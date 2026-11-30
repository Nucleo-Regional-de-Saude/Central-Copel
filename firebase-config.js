/* Configuração do compartilhamento (Firebase). Enquanto estiver vazio, a Central funciona só neste navegador.
   Preencha conforme o GUIA-COMPARTILHAMENTO.md. Esses valores identificam o projeto e NÃO são senhas;
   quem protege os dados são o login Google e as regras do Firestore (firestore.rules). */
window.COPEL_FIREBASE = {
  apiKey: 'AIzaSyCuulaT_SPyi1J7UtE3BukB0D1xaQlBH30',
  authDomain: 'central-copel.firebaseapp.com',
  projectId: 'central-copel',
  appId: '1:455869168534:web:f70a95a1fe87e135803bb7',
  /* e-mails que verão e editarão os dados (precisam ser os mesmos das regras do Firestore) */
  allowedEmails: ['akymrocha@gmail.com', 'janiohrgjunior@gmail.com', 'nrsexttemporario@gmail.com']
};
