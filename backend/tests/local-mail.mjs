const brevoEndpoint = "https://api.brevo.com/v3/smtp/email";
const fetch = globalThis.fetch;

globalThis.fetch = async (input, init) => {
  const url =
    typeof input === "string"
      ? input
      : input instanceof URL
        ? input.href
        : input.url;
  if (url !== brevoEndpoint) {
    return fetch(input, init);
  }
  return new Response(null, { status: 201 });
};
