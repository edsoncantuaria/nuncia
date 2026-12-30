import { t } from '../i18n';

/** What a screen shows when its data did not arrive; the caller binds `#again`. */
export const loadError = (title = t('load.error'), body = t('load.errorBody')) =>
  `<div class="state bad" role="alert"><h2>${title}</h2><p>${body}</p><button type="button" class="btn" id="again">${t('retry')}</button></div>`;
