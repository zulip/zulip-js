const chai = require('chai');
const zulip = require('../../lib');
const common = require('../common');

chai.should();

describe('User groups', () => {
  it('should fetch user groups through the initialized client', async () => {
    const output = {
      result: 'success',
      msg: '',
      user_groups: [
        {
          id: 1,
          name: 'support',
          description: 'Support team',
          members: [5, 6],
        },
      ],
    };
    common.stubNetwork((url, options) => {
      url.should.equal(`${common.config.apiURL}/user_groups`);
      options.method.should.equal('GET');
      options.should.not.have.property('body');
    }, output);

    const client = await zulip({ ...common.config });
    const data = await client.userGroups.retrieve();
    data.should.deep.equal(output);
  });

  [true, false].forEach((includeDeactivatedGroups) => {
    it(`should pass include_deactivated_groups=${includeDeactivatedGroups}`, async () => {
      common.stubNetwork(
        (url, options) => {
          url.should.equal(
            `${common.config.apiURL}/user_groups?include_deactivated_groups=${includeDeactivatedGroups}`,
          );
          options.method.should.equal('GET');
          options.should.not.have.property('body');
        },
        { result: 'success', msg: '', user_groups: [] },
      );

      const client = await zulip({ ...common.config });
      const data = await client.userGroups.retrieve({
        include_deactivated_groups: includeDeactivatedGroups,
      });
      data.user_groups.should.deep.equal([]);
    });
  });

  it('should preserve API error responses', async () => {
    const output = {
      result: 'error',
      msg: 'Not allowed for guest users',
      code: 'BAD_REQUEST',
    };
    common.stubNetwork(() => {}, output);

    const client = await zulip({ ...common.config });
    const data = await client.userGroups.retrieve();
    data.should.deep.equal(output);
  });
});
