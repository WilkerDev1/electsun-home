buildscript {
    // AGP 9 trae Kotlin dentro; así usa la misma versión que los complementos de abajo.
    dependencies { classpath("org.jetbrains.kotlin:kotlin-gradle-plugin:${libs.versions.kotlin.get()}") }
    repositories { google(); mavenCentral() }
}
plugins {
    alias(libs.plugins.android) apply false
    alias(libs.plugins.compose) apply false
    alias(libs.plugins.serializacion) apply false
}
