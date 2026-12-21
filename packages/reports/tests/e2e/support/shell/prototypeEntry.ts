import { mount } from 'svelte';
import '../../../../src/lib/styles/base.css';
import '../../../../src/lib/styles/base-2.css';
import '../../../../src/lib/styles/base-3.css';
import '../../../../src/lib/styles/gallery.css';
import '../../../../src/lib/styles/gallery-2.css';
import '../../../../src/lib/styles/harness.css';
import '../../../../src/lib/styles/home-scheme.css';
import '../../../../src/lib/styles/hub-home/index.css';
import PrototypeFixture from './PrototypeFixture.svelte';

mount(PrototypeFixture, { target: document.getElementById('app') as HTMLElement });
