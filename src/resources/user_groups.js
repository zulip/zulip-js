const api = require('../api');

function userGroups(config) {
  return {
    retrieve: (params) => {
      const url = `${config.apiURL}/user_groups`;
      return api(url, config, 'GET', params);
    },
  };
}

module.exports = userGroups;
