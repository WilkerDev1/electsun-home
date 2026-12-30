import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    alias(libs.plugins.android)
    alias(libs.plugins.compose)
    alias(libs.plugins.serializacion)
}

/** El servidor con el que se compila: la misma variable que usa la app del teléfono. */
fun servidor(siNo: String) = System.getenv("ELECTSUN_SERVIDOR")?.trim()?.trimEnd('/')?.ifEmpty { null } ?: siNo

android {
    namespace = "net.electsun.home"
    compileSdk = 37
    defaultConfig {
        applicationId = "net.electsun.home"
        minSdk = 33
        targetSdk = 36
        // Siempre por debajo de 7000: si alguien abre este APK en el teléfono, Android lo rechaza en vez de pisar la app.
        versionCode = 103
        versionName = "0.3.0"
        androidResources.localeFilters += listOf("es")
    }
    signingConfigs {
        create("prueba") {
            storeFile = file(System.getenv("ELECTSUN_FIRMA") ?: "${System.getProperty("user.home")}/.android/debug.keystore")
            storePassword = System.getenv("ELECTSUN_FIRMA_CLAVE") ?: "android"
            keyAlias = System.getenv("ELECTSUN_FIRMA_ALIAS") ?: "androiddebugkey"
            keyPassword = System.getenv("ELECTSUN_FIRMA_CLAVE") ?: "android"
        }
    }
    buildTypes {
        debug {
            buildConfigField("String", "SERVIDOR", "\"${servidor("http://10.0.2.2:8150")}\"")
            manifestPlaceholders["textoClaro"] = "true"
            buildConfigField("boolean", "ESCENAS", "true")
        }
        release {
            buildConfigField("String", "SERVIDOR", "\"${servidor("https://app.electsun.net")}\"")
            // Solo si se compila contra un servidor de pruebas sin cifrar.
            manifestPlaceholders["textoClaro"] = "${servidor("https:").startsWith("http:")}"
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "reglas.pro")
            signingConfig = signingConfigs.getByName("prueba")
            buildConfigField("boolean", "ESCENAS", "false")
        }
        // La de reparto con las escenas de mentira: solo para medir la fluidez. No se reparte.
        create("medida") {
            initWith(getByName("release"))
            matchingFallbacks += "release"
            buildConfigField("boolean", "ESCENAS", "true")
        }
    }
    sourceSets {
        getByName("debug") { kotlin.directories += "src/mentira/kotlin" }
        getByName("medida") { kotlin.directories += "src/mentira/kotlin" }
    }
    buildFeatures { compose = true; buildConfig = true }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
    packaging { resources.excludes += setOf("META-INF/*.version", "META-INF/{AL2.0,LGPL2.1}", "kotlin/**", "DebugProbesKt.bin") }
    lint { checkReleaseBuilds = false }
}

kotlin { compilerOptions { jvmTarget.set(JvmTarget.JVM_17) } }

dependencies {
    implementation(platform(libs.compose.bom))
    implementation(libs.compose.ui)
    implementation(libs.compose.tooling.preview)
    implementation(libs.wear.material3)
    implementation(libs.wear.foundation)
    implementation(libs.wear.navigation)
    implementation(libs.wear.input)
    implementation(libs.wear.remoto)
    implementation(libs.wear.tooling.preview)
    implementation(libs.activity.compose)
    implementation(libs.lifecycle.compose)
    implementation(libs.lifecycle.viewmodel)
    implementation(libs.core)
    implementation(libs.splash)
    implementation(libs.shapes)
    implementation(libs.tiles)
    implementation(libs.protolayout)
    implementation(libs.protolayout.material3)
    implementation(libs.complicaciones)
    implementation(libs.futures)
    implementation(libs.profileinstaller)
    implementation(libs.serializacion)
    implementation(libs.okhttp)
    implementation(libs.zxing)
    implementation(libs.wearable)
    implementation(libs.work)
    debugImplementation(libs.compose.tooling)
    debugImplementation(libs.tiles.preview)
    debugImplementation(libs.tiles.tooling)
    testImplementation(libs.junit)
}
