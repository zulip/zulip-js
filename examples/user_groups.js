const zulip = require('../lib');

const config = {
  username: process.env.ZULIP_USERNAME,
  apiKey: process.env.ZULIP_API_KEY,
  realm: process.env.ZULIP_REALM,
};

(async () => {
  const z = await zulip(config);
  console.log(await z.userGroups.retrieve());
  console.log(
    await z.userGroups.retrieve({ include_deactivated_groups: true }),
  );
})();
