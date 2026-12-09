/* AdsOS 4.0 Halo 2.x Plugin Entrypoint (MIT License) */
package run.halo.adsos4;

import org.springframework.stereotype.Component;
import run.halo.app.plugin.BasePlugin;
import run.halo.app.plugin.PluginContext;

@Component
public class Adsos4Plugin extends BasePlugin {
  public static final String LICENSE = "MIT";

  public Adsos4Plugin(PluginContext context) {
    super(context);
  }

  @Override
  public void start() {
    // Halo 2.x reactive settings & routes registered via Spring beans.
  }

  @Override
  public void stop() {
    // Cleanup handled by Halo plugin lifecycle.
  }
}
