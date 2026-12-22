/*
 * Copyright (C) 2026 Thomas Akehurst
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
 */
package com.github.tomakehurst.wiremock.admin.tasks;

import com.github.tomakehurst.wiremock.admin.AdminTask;
import com.github.tomakehurst.wiremock.common.Errors;
import com.github.tomakehurst.wiremock.common.Urls;
import com.github.tomakehurst.wiremock.common.url.PathParams;
import com.github.tomakehurst.wiremock.core.Admin;
import com.github.tomakehurst.wiremock.http.ResponseDefinition;
import com.github.tomakehurst.wiremock.security.NotAuthorisedException;
import com.github.tomakehurst.wiremock.store.BlobStore;
import com.github.tomakehurst.wiremock.store.Stores;
import com.github.tomakehurst.wiremock.stubbing.ServeEvent;
import java.nio.file.InvalidPathException;

/** A task for the stub file named by the rest of the path, e.g. {@code /files/dir/a%20b.json}. */
abstract class AbstractStubFileTask implements AdminTask {

  private final Stores stores;

  AbstractStubFileTask(Stores stores) {
    this.stores = stores;
  }

  @Override
  public final ResponseDefinition execute(
      Admin admin, ServeEvent serveEvent, PathParams pathParams) {
    String filename = Urls.decodePath(pathParams.get("0"));
    try {
      return execute(stores.getFilesBlobStore(), filename, serveEvent);
    } catch (NotAuthorisedException e) {
      // the message of the exception names folders of the server
      return ResponseDefinition.notPermitted("Access to this file is not permitted");
    } catch (InvalidPathException e) {
      return ResponseDefinition.badRequest(Errors.single(10, "Invalid file name"));
    }
  }

  abstract ResponseDefinition execute(BlobStore files, String filename, ServeEvent serveEvent);
}
