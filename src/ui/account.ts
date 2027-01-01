import type { Account, Details } from '../core/account.ts';

const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;

/** Sign in, create an account and sign out in the lobby. */
export function accountForm(account: Account, onLogout: () => void) {
  const dialog = $<HTMLDialogElement>('#account-form'), form = dialog.querySelector('form')!, title = $('#account-title'), problem = form.querySelector('p')!, submit = form.querySelector<HTMLButtonElement>('[type=submit]')!, password = form.querySelector<HTMLInputElement>('[name=password]')!;
  let how: 'register' | 'login' = 'login';
  const label = () => (how === 'register' ? 'Create Account' : 'Sign In');
  const open = (next: typeof how) => {
    how = next; form.reset(); problem.textContent = ''; title.textContent = how === 'register' ? 'Create Account' : 'Sign In'; submit.textContent = label();
    password.autocomplete = how === 'register' ? 'new-password' : 'current-password';
    form.querySelectorAll<HTMLElement>('.new').forEach((e) => { e.hidden = how === 'login'; });
    dialog.showModal();
  };
  form.onsubmit = async (e) => {
    e.preventDefault();
    const v = Object.fromEntries(new FormData(form)) as unknown as Details;
    submit.disabled = true; submit.textContent = 'One moment…'; problem.textContent = '';
    problem.textContent = (await account.enter(how, how === 'register' ? v : { uname: v.uname, password: v.password })) ?? '';
    submit.disabled = false; submit.textContent = label();
    if (!problem.textContent) { form.reset(); dialog.close(); }
  };
  form.querySelector<HTMLElement>('.cancel')!.onclick = () => dialog.close();
  $('#login').onclick = () => open('login'); $('#register').onclick = () => open('register'); $('#logout').onclick = onLogout;
  return () => {
    const inside = account.name !== undefined;
    $('#account').hidden = !account.available; $('#login').hidden = $('#register').hidden = inside; $('#logout').hidden = !inside;
  };
}
