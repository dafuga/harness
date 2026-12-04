import { mount } from 'svelte';
import '../../../desktop/src/lib/styles/workspace.css';
import '../../../desktop/src/lib/styles/design.css';
import '../../src/lib/styles/hub.css';
import DeviceAccessFixture from './new-device-access-dialog-fixture.svelte';

mount(DeviceAccessFixture, { target: document.body });
