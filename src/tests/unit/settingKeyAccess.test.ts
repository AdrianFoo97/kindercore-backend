import { describe, it, expect } from 'vitest';
import { settingKeyAccess } from '../../constants/settingKeyAccess.js';

// Who may change a setting besides Admins (PATCH /api/settings/:key). The key comes from the address, so it can be
// a name every JavaScript object already has — those must read as "Admin-only", like any other unlisted key.

describe('Who may change a setting — names every object already has', () => {
  it('treats constructor, toString, __proto__, hasOwnProperty and valueOf as unlisted settings: Admin-only', () => {
    for (const key of ['constructor', 'toString', '__proto__', 'hasOwnProperty', 'valueOf']) {
      expect(settingKeyAccess(key), key).toBeNull();
    }
  });

  it('still finds a listed setting’s owners, and the pay owners for an EPF setting', () => {
    expect(settingKeyAccess('appointment_duration_minutes')).toEqual([{ module: 'MARKETING' }]);
    expect(settingKeyAccess('epf_rate_above')).toEqual([{ module: 'HR', fn: 'HR_SEE_PAY' }]);
    expect(settingKeyAccess('some_new_setting')).toBeNull();
  });
});
