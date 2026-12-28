/**
 * If not stated otherwise in this file or this component's LICENSE
 * file the following copyright and licenses apply:
 *
 * Copyright 2026 RDK Management
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 * http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 **/

import XcastApi from './api/XcastApi.js';
import AppApi from './api/AppApi.js';
import { GLOBALS } from './Config/Config.js';
import AppController from './AppController.js';
import { ThunderError } from './api/ThunderError.js';
import AppManager from './api/AppManagerApi.js';
import packageManager from './api/PackageManagerApi.js';
import PwrManager from './PowerManager.js';

const appApi = new AppApi();
let instance = null;

const DIAL_APPS = {
  "YouTube": {
    id: "com.rdkcentral.youtube",
    cors: ".youtube.com",
  },
  "Netflix": {
    id: "com.rdkcentral.Netflix",
    cors: ".netflix.com",
  }
};

function dialIntent(action, data) {
  return JSON.stringify({
    action,
    context: {
      source: "DIAL",
    },
    data,
  });
}

export default class DIALManager {
  /**
   * @returns {DIALManager}
   */
  static get() {
    // create instance for dial manager.and return
    if (instance === null) {
      instance = new DIALManager();
    }

    return instance;
  }

  /** @private */
  appController = AppController.get();
  /** @private */
  xcastApi = new XcastApi();
  /** @private */
  started = false;

  /** @private */
  constructor() {
    const DEBUG = true;

    const PREFIX = "DIALManager: ";
    const debug = (fnc, ...args) => {
      fnc(PREFIX + args.join(" - "));
    };

    this.ERR = debug.bind(null, console.error);
    this.WARN = debug.bind(null, console.warn);
    this.isLegacyMode = false;

    if (DEBUG) {
      this.INFO = debug.bind(null, console.info);
      this.LOG = debug.bind(null, console.log);
    } else {
      this.INFO = this.LOG = () => { };
    }
    this.xcastAppIdMap = new Map();
    this._registeredApps = [];
  }

  _getXcastAppId(applicationName) {
    if (!applicationName) {
      return null;
    }
    const appName = String(applicationName).trim();
    if (this.xcastAppIdMap.has(appName)) {
      return this.xcastAppIdMap.get(appName);
    }
    for (const [registeredName, appId] of this.xcastAppIdMap.entries()) {
      if (registeredName.toLowerCase() === appName.toLowerCase()) {
        return appId;
      }
    }
    return null;
  }

  _registerXcastApplication(params, name, prefix, cors, appId, query = 'source_type=12', payload = `${name.toLowerCase()}_payload`, allowStop = 1) {
    params.applications.push({
      name,
      appid: appId, // XCast JSON-RPC key is lowercase "appid"
      prefix,
      cors,
      query,
      payload,
      allowStop
    });
    this.xcastAppIdMap.set(name, appId);
    this.LOG("_registerXcastApplication params: " + JSON.stringify(params));
    this.LOG("_registerXcastApplication xcastAppIdMap: " + JSON.stringify(Array.from(this.xcastAppIdMap.entries())));
  }

  _unregisterXcastApplication(appNames = []) {
    this.xcastApi.unregisterApplications(appNames);
  }

  /**
   * @param {string} applicationName
   * @param {import('./AppController.js').AppState} appControllerState
   */
  // tha application state is set based on appcontroller state.
  async setApplicationState(applicationName, appControllerState) {
    let state = 'stopped';

    switch (appControllerState) {
      case undefined:
      case 'APP_STATE_UNLOADED':
      case 'APP_STATE_LOADING':
      case 'APP_STATE_INITIALIZING':
        break;
      case 'APP_STATE_ACTIVE':
        state = 'running';
        break;
      case 'APP_STATE_PAUSED':
      case 'APP_STATE_SUSPENDED':
      case 'APP_STATE_HIBERNATED':
        state = 'suspended';
        break;
      case 'APP_STATE_TERMINATING':
        break;
      default:
        this.ERR(`Received invalid state: ${appControllerState} for ${applicationName}`);
        break;
    }

    // it contains current state of the app along with app name
    const appState = {
      applicationName,
      state,
      applicationId: "",
    };

    this.LOG(`Set ${applicationName} state to ${state}`);

    if (!this.isLegacyMode) {
      this.LOG(`Skipping XCAST App State Reporting for ${applicationName} as legacyMode is disabled.`);
      return;
    }

    try {
      // get current status of the app state.
      const status = await this.xcastApi.setApplicationState(appState);
      if (status === false) {
        throw new Error("Got false");
      }
    } catch (err) {
      this.ERR(`setApplicationState() failed ${err}`);
    }
  }

  /**
   * @returns {Promise<any>}
   */
  // main intialisation of DIAL support,it is called from app.js file
  // it is called in init state,it triggers whenever the app is started.
  // @param {boolean} legacyMode - Indicates whether to use legacy mode for DIAL initialization using xcast APIs alone.
  async start(legacyMode = false) {
    this.isLegacyMode = legacyMode;
    this.LOG(`Starting with legacyMode = ${this.isLegacyMode}`);
    if (this.started) {
      throw new Error("DIALManager already started!");
    }

    this.started = true;

    if (this.isLegacyMode) {
      await this.activateXcast();
      this.registerXcastListeners();
    } else {
      this.LOG("Skipping Xcast activation and event registration as legacyMode is disabled.");
    }

    await this.configureFriendlyName();

    await this.enableDiscovery();

    await this.configureStandby();

    await this.registerDialApplications();

    this.registerLifecycleListener();

    this._xcastPackageChangeListener = (action, data) => {
      if (action === 'installed' || action === 'uninstalled') {
        this.LOG(`package changed (${action}), refreshing app registrations: ` + JSON.stringify(data));
        this.WARN(`Xcast app registration refresh is not implemented yet.`);
        this._registerXcastApplications(action, data?.appId).catch(err => {
          this.ERR("Error refreshing Xcast app registrations: " + JSON.stringify(err));
        });
      }
    };
    this.appController.addPackageChangedListener(this._xcastPackageChangeListener);

    this.INFO("DIALManager.start() completed");
  }

  async activateXcast() {
    if (!await this.xcastApi.activate()) {
        throw new Error("XcastApi activation failed");
    }
  }

  async configureFriendlyName() {
    const serialNumber = await appApi.getSerialNumber().catch(() => "") || "DefaultSLNO";
    const model = await this.xcastApi.getModelName().catch(() => "") || ("RDK" + GLOBALS.deviceType);
    const friendlyName = appApi.getUserFriendlyName() ||
      (model + (serialNumber.length < 6 ? serialNumber : serialNumber.slice(-6)));

    this.LOG(`Set friendly name to: ${friendlyName}`);
      await appApi.setFriendlyName(friendlyName).catch(err => {
      const terr = new ThunderError(`appApi.setFriendlyName(${friendlyName})`, err);
      this.ERR(`DIALManager.start() ${terr}`);
      });
  }

  async enableDiscovery() {
    await this.xcastApi.setEnabled(true).then(() =>
            {
              GLOBALS.LocalDeviceDiscoveryStatus = true;
            }
            ).catch(err => {
            GLOBALS.LocalDeviceDiscoveryStatus = false;
            const terr = new ThunderError(
                    `xcastApi.setEnabled(true)`,
                    err
                );

            this.ERR(`DIALManager.enableDiscovery() ${terr}`);
        });
  }

  async configureStandby() {
    await this.xcastApi
        .setStandbyBehavior("active")
        .catch(err => {
            const terr =
                new ThunderError(
                    `xcastApi.setStandbyBehavior("active")`,
                    err
                );

            this.ERR(
                `DIALManager.configureStandby() ${terr}`
            );
        });
  }

  getRegisteredApps() {
    return Promise.resolve(this._registeredApps);
  }

  resetRegisteredApps() {
    this._registeredApps = [];
  }

  updateRegisteredApps(payload) {
    if (payload && payload.applications.length > 0) {
      for (const app of payload.applications) {
        let updated = false;
        // replace this._registeredApps if it has the same name & appid
        this._registeredApps.forEach((element, index) => {
          this.LOG("updateRegisteredApps: comparing " + JSON.stringify(element) + " with " + JSON.stringify(app));
          if (element.name === app.name && element.appid === app.appid) {
            this._registeredApps[index] = app;
            updated = true;
          }
        });
        if (!updated) {
          this._registeredApps.push(app);
        }
      }
    }
    this.LOG("updateRegisteredApps: _registeredApps is " + JSON.stringify(this._registeredApps));
  }

  removeRegisteredApps(appNames = []) {
    if (appNames && appNames.length > 0) {
      this._registeredApps = this._registeredApps.filter(
        (element) => !appNames.includes(element.name)
      );
    }
    this.LOG("removeRegisteredApps: _registeredApps is " + JSON.stringify(this._registeredApps));
  }


  async _registerXcastApplications(action = null, dataAppId = null) {
    try {
      // Package manager related trigger.
      if (action && dataAppId) {
        const registered = await this.getRegisteredApps();
        this.LOG("Currently registered applications: " + JSON.stringify(registered));
        if (Array.isArray(registered) && dataAppId) {
          const appNameToUnregister = registered.find(app => app?.appId === dataAppId || app?.appid === dataAppId);
          if (appNameToUnregister && "uninstalled" === action) {
            this.LOG("Unregistering application with appId: " + dataAppId + " and name: " + appNameToUnregister.name);
            const result = await this.xcastApi.unregisterApplications([appNameToUnregister.name]);
            if (result?.success) {
              this.removeRegisteredApps([appNameToUnregister.name]);
              this.xcastAppIdMap.delete(appNameToUnregister.name);
            }
            return result;
          } else if (!appNameToUnregister && "installed" === action) {
            this.LOG("Application: " + dataAppId + " installed, register now");
            const config = await packageManager.get().getConfigForInstalledPackage(dataAppId);
            const appName = config?.name || config?.applicationName;
            if (!appName) {
              this.WARN("Missing app name for package registration: " + JSON.stringify(config));
              return;
            }
            const params = { applications: [] };
            const rdkDialCfg = config?.configuration?.["urn:rdk:config:dial"];
            if (!rdkDialCfg) return;
            const corsDomains = Array.isArray(rdkDialCfg?.corsDomains) ? [...rdkDialCfg.corsDomains] : [];
            const query = "source_type=12";
            this._registerXcastApplication(params, appName, "my" + appName, corsDomains.join(" "), dataAppId, query);
            if (params.applications.length > 0) {
              const success = await this.xcastApi.registerApplications(params);
              if (true !== success?.success) {
                throw new Error("Platform plugin interface rejected the application registration parameters payload");
              } else {
                this.LOG("Application registered successfully");
                this.updateRegisteredApps({ applications: params.applications });
              }
              return;
            }
          } else {
            this.LOG("No action required for application with appId: " + dataAppId + " and name: " + (appNameToUnregister?.name || "unknown"));
          }
        } else {
          this.LOG("No registered applications found for appId: " + dataAppId);
        }
      } else {
        // Initial registration flow.
        const params = { applications: [] };
        const res = await packageManager.get().getConfigListForInstalledPackages("dial");
        const configs = Array.isArray(res) ? res : [];
        const nextAppIdMap = new Map();

        for (const config of configs) {
          const appId = config?.id || config?.appId;
          const appName = config?.name;

          if (!appId || !appName) {
            this.WARN("Skipping config with missing appId or name: " + JSON.stringify(config));
            continue;
          }

          const rdkDialCfg = config?.configuration?.["urn:rdk:config:dial"];
          if (!rdkDialCfg) continue;
          const corsDomains = Array.isArray(rdkDialCfg?.corsDomains) ? [...rdkDialCfg.corsDomains] : [];

          const query = "source_type=12";
          this._registerXcastApplication(params, appName, "my" + appName, corsDomains.join(" "), appId, query);
          nextAppIdMap.set(appName, appId);
        }

        if (params.applications.length === 0) {
          this.WARN("Xcast: No supported applications isolated for registration pipeline");
          return;
        }

        this.xcastAppIdMap = nextAppIdMap;

        const success = await this.xcastApi.registerApplications(params);
        if (true !== success?.success) {
          throw new Error("Platform plugin interface rejected the application registration parameters payload");
        } else {
          this.LOG("Application registered successfully");
          this.updateRegisteredApps({ applications: params.applications });
        }
      }
    } catch (err) {
      this.ERR(`_registerXcastApplications(): ${err}`);
    }
  }

  async registerDialApplications() {
    let params = { "applications": [] };
    if (this.isLegacyMode) {
      for (const appName in DIAL_APPS) {
        try {
          const app = DIAL_APPS[appName];

          if (await this.appController.isPackageInstalled(app.id)) {
            params.applications.push({
              name: appName,
              cors: app.cors
            });
          }
        } catch (err) {
          this.ERR(
            `registerDialApplications(): ${err}`
          );
        }
      }
    } else {
      try {
        await this._registerXcastApplications();
      } catch (err) {
        this.ERR("Error fetching installed apps: " + JSON.stringify(err));
      }
      return;
    }

    this.INFO(`Register DIAL apps: ${JSON.stringify(params)}`);

    await this.xcastApi
        .registerApplications(params)
        .catch(err => {
            const terr =
                new ThunderError(
                    `xcastApi.registerApplications()`,
                    err
                );
            this.ERR(
                `registerDialApplications(): ${terr}`
            );
        });
  }

  registerLifecycleListener() {
    this.appController.addAppLifecycleStateListener((id, state) => {
      for (const [appName, appId] of this.xcastAppIdMap.entries()) {
        if (id === appId) {
          this.setApplicationState(appName, state);
          break;
        }
      }
    });
  }

  /**
   * @public
   * @param {Object} data - Launch request data
   * @param {string} data.id - App ID (package ID or friendly name)
   * @param {Object} data.intent - Launch intent
   * @returns {Promise<any>}
   */
  async handleDialLaunchRequest(data) {
    if (this.isLegacyMode) {
      this.ERR(`handleDialLaunchRequest() should not be used in legacy mode.`);
      return;
    }

    let appId = null;

    if (!data?.id) {
      this.ERR(`handleDialLaunchRequest(): missing app ID`);
      return;
    }

    // Resolve app ID - check if it's a friendly name in xcastAppIdMap
    if (this.xcastAppIdMap.has(data.id)) {
      appId = this.xcastAppIdMap.get(data.id);
    } else {
      // Check if it's already a package ID (search in xcastAppIdMap values)
      for (const [name, id] of this.xcastAppIdMap.entries()) {
        if (id === data.id) {
          appId = id;
          break;
        }
      }
    }

    if (!appId) {
      this.ERR(`handleDialLaunchRequest(): app ${data.id} is not registered`);
      return;
    }

    await PwrManager.turnON();

    const isActive = this.appController.getAppLifecycleState(appId) === 'APP_STATE_ACTIVE';
    this.INFO(`handleDialLaunchRequest: isActive=${isActive} appId=${appId} intent=${JSON.stringify(data.intent)}`);
    if (isActive) {
      await this.appController.sendIntent(appId, data.intent);
    } else {
      await this.appController.launch(appId, data.intent);
    }
  }

  /**
   * @private
   * Handles Xcast events by resolving app names through the registered app map
   * @param {string} event - Event type
   * @param {Object} notification - Xcast event notification
   * @returns {Promise<any>}
   */
  async handleXcastEvent(event, notification) {
    this.INFO(`${event}: ${JSON.stringify(notification)}`);

    if (!notification?.applicationName) {
      this.ERR(`${event}: missing applicationName`);
      return;
    }

    const appId = this.xcastAppIdMap.get(notification.applicationName);
    if (!appId) {
      this.INFO(`${event}: ${notification.applicationName} is not registered`);
      return;
    }

    try {
      switch (event) {
        case 'onApplicationLaunchRequest': {
          const intent = dialIntent("launch", {
            dialPayload: notification.strPayLoad,
            additionalDataUrl: notification.strAddDataUrl,
          });
          const isActive = this.appController.getAppLifecycleState(appId) === 'APP_STATE_ACTIVE';
          if (isActive) {
            await this.appController.sendIntent(appId, intent);
          } else {
            await this.appController.launch(appId, intent);
          }
          break;
        }
        case 'onApplicationHideRequest':
          await this.appController.close(appId);
          break;
        case 'onApplicationResumeRequest':
          if (this.appController.getAppLifecycleState(appId) !== 'APP_STATE_ACTIVE') {
            await this.appController.launch(appId);
          }
          break;
        case 'onApplicationStopRequest':
          await this.appController.terminate(appId);
          break;
        case 'onApplicationStateRequest':
          await this.setApplicationState(notification.applicationName, this.appController.getAppLifecycleState(appId));
          break;
      }
    } catch (err) {
      this.ERR(`${event}: ${err}`);
    }
  }

  /** @private */
  registerXcastListeners() {
    this.xcastApi.registerEvent('onApplicationLaunchRequest', async notification => {
      await this.handleXcastEvent('onApplicationLaunchRequest', notification);
    });

    this.xcastApi.registerEvent('onApplicationHideRequest', async notification => {
      await this.handleXcastEvent('onApplicationHideRequest', notification);
    });

    this.xcastApi.registerEvent('onApplicationResumeRequest', async notification => {
      await this.handleXcastEvent('onApplicationResumeRequest', notification);
    });

    this.xcastApi.registerEvent('onApplicationStopRequest', async notification => {
      await this.handleXcastEvent('onApplicationStopRequest', notification);
    });

    this.xcastApi.registerEvent('onApplicationStateRequest', async notification => {
      await this.handleXcastEvent('onApplicationStateRequest', notification);
    });
  }
}
