'use strict';

/**
 * The version of the IRIOS Media cartridges (int_irios and bm_irios ship together, with the same version) and the
 * GitHub repository of their releases. Shown in Business Manager (Merchant Tools → IRIOS Media), which also tells when
 * there is a newer release. Kept equal to package.json and to the CHANGELOG by the tests; bumped when releasing.
 */
module.exports = {
    VERSION: '1.0.0',
    REPOSITORY: 'IRIOSMedia/iriosmedia-salesforce-cartridge'
};
