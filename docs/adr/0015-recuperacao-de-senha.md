# 0015. Recuperação de senha por código enviado por e-mail

- **Data:** 2026-12-02
- **Status:** aceito
- **Issue:** #69

## Contexto

A API precisa recuperar o acesso sem expor quais e-mails têm conta e invalidar
as sessões anteriores quando uma senha é trocada.

## Decisão

- Enviar pelo [Resend](https://resend.com/docs/api-reference/emails/send-email).
  Configure `RESEND_API_KEY` e `PASSWORD_RESET_FROM_EMAIL` no ambiente da API.
  O remetente deve usar um domínio verificado no Resend. Teste primeiro no ambiente dev.
  Sem as duas variáveis, a API roda normalmente e o envio fica desativado.
- Gerar seis dígitos aleatórios e guardar só o HMAC-SHA256 do código, vinculado à conta
  e assinado com o segredo do servidor. O código vence em 15 minutos. Um novo pedido
  substitui o código anterior depois que o Resend aceita o envio. Os limites por IP e
  e-mail são separados dos de login.
- Serializar emissão e consumo com um bloqueio na linha do usuário. Ao consumir o
  código, marcar a linha como excluída e aumentar a versão de sessão na mesma transação
  que troca a senha.
- Emitir a versão da sessão no JWT. Tokens anteriores à mudança são tratados como
  versão zero e seguem válidos até vencerem ou até a troca de senha.

## Consequências

O Resend recebe o e-mail e o código para entregar a mensagem. A resposta de
solicitação é genérica, e a chamada ao provedor roda depois que a resposta sai.
Se o envio falhar, a API registra uma mensagem genérica e preserva o código anterior
e seu prazo. A pessoa pode solicitar outro código dentro dos limites.
O provedor precisa ser configurado e validado antes
da ativação das telas.
